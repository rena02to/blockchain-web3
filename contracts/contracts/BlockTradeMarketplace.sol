// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Block Trade escrow with one administrator for disputed physical-item sales.
/// @notice Prices are in wei. Delivery evidence and personal data are kept off-chain.
contract BlockTradeMarketplace is Ownable2Step, ReentrancyGuard {
    enum ListingStatus { Missing, Available, Reserved, Sold, Cancelled }
    enum OrderStatus { Missing, Custody, Disputed, Released, Refunded }

    struct Listing {
        address seller;
        uint256 price;
        ListingStatus status;
    }

    struct Order {
        uint256 listingId;
        address buyer;
        address seller;
        uint256 price;
        OrderStatus status;
    }

    uint256 public constant MAX_BATCH_SIZE = 20;
    uint256 public nextListingId = 1;
    uint256 public nextOrderId = 1;
    uint256 public escrowed;
    uint256 public totalClaimable;

    mapping(uint256 => Listing) public listings;
    mapping(uint256 => Order) public orders;
    mapping(address => uint256) public claimable;

    error InvalidPrice();
    error InvalidRecipient();
    error ListingUnavailable(uint256 listingId);
    error WrongSeller();
    error OwnListing();
    error PriceChanged(uint256 listingId);
    error IncorrectPayment();
    error InvalidBatch();
    error WrongBuyer();
    error WrongParticipant();
    error InvalidOrderState(uint256 orderId);
    error InvalidEvidence();
    error NothingToWithdraw();
    error WithdrawalFailed();
    error AdministratorRequired();

    event ListingCreated(uint256 indexed listingId, address indexed seller, uint256 price);
    event ListingUpdated(uint256 indexed listingId, uint256 price);
    event ListingCancelled(uint256 indexed listingId);
    event OrderCreated(
        uint256 indexed orderId, uint256 indexed listingId,
        address indexed buyer, address seller, uint256 price
    );
    event DisputeOpened(uint256 indexed orderId, address indexed participant, bytes32 evidenceHash);
    event OrderSettled(uint256 indexed orderId, OrderStatus status, address indexed beneficiary, uint256 amount);
    event DisputeResolved(uint256 indexed orderId, address indexed administrator, bool refundBuyer);
    event Withdrawn(address indexed beneficiary, address indexed recipient, uint256 amount);

    constructor(address administrator) Ownable(administrator) {}

    function createListing(uint256 price) external returns (uint256 listingId) {
        if (price == 0) revert InvalidPrice();
        listingId = nextListingId++;
        listings[listingId] = Listing(msg.sender, price, ListingStatus.Available);
        emit ListingCreated(listingId, msg.sender, price);
    }

    function updateListing(uint256 listingId, uint256 price) external {
        Listing storage listing = _availableListing(listingId);
        if (listing.seller != msg.sender) revert WrongSeller();
        if (price == 0) revert InvalidPrice();
        listing.price = price;
        emit ListingUpdated(listingId, price);
    }

    function cancelListing(uint256 listingId) external {
        Listing storage listing = _availableListing(listingId);
        if (listing.seller != msg.sender) revert WrongSeller();
        listing.status = ListingStatus.Cancelled;
        emit ListingCancelled(listingId);
    }

    function buy(uint256 listingId, uint256 expectedPrice) external payable returns (uint256 orderId) {
        orderId = _createOrder(listingId, expectedPrice);
        if (msg.value != expectedPrice) revert IncorrectPayment();
    }

    /// @notice The entire cart reverts if any listing is unavailable, repeated, or repriced.
    function buyBatch(uint256[] calldata listingIds, uint256[] calldata expectedPrices) external payable {
        uint256 count = listingIds.length;
        if (count == 0 || count > MAX_BATCH_SIZE || count != expectedPrices.length) revert InvalidBatch();
        uint256 total;
        for (uint256 i; i < count; ++i) {
            _createOrder(listingIds[i], expectedPrices[i]);
            total += expectedPrices[i];
        }
        if (msg.value != total) revert IncorrectPayment();
    }

    function confirmReceipt(uint256 orderId) external {
        Order storage order = _orderInState(orderId, OrderStatus.Custody);
        if (order.buyer != msg.sender) revert WrongBuyer();
        _settle(orderId, order, false);
    }

    function refund(uint256 orderId) external {
        Order storage order = _orderInState(orderId, OrderStatus.Custody);
        if (order.seller != msg.sender) revert WrongSeller();
        _settle(orderId, order, true);
    }

    /// @param evidenceHash Hash of the off-chain dispute record, excluding personal data.
    function openDispute(uint256 orderId, bytes32 evidenceHash) external {
        Order storage order = _orderInState(orderId, OrderStatus.Custody);
        if (msg.sender != order.buyer && msg.sender != order.seller) revert WrongParticipant();
        if (evidenceHash == bytes32(0)) revert InvalidEvidence();
        order.status = OrderStatus.Disputed;
        emit DisputeOpened(orderId, msg.sender, evidenceHash);
    }

    /// @notice Only the current administrator can resolve a disputed order.
    function resolveDispute(uint256 orderId, bool refundBuyer) external onlyOwner {
        Order storage order = _orderInState(orderId, OrderStatus.Disputed);
        _settle(orderId, order, refundBuyer);
        emit DisputeResolved(orderId, msg.sender, refundBuyer);
    }

    /// @notice Withdraws the caller's full available balance to the chosen recipient.
    function withdraw(address payable recipient) external nonReentrant {
        if (recipient == address(0) || recipient == address(this)) revert InvalidRecipient();
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        claimable[msg.sender] = 0;
        totalClaimable -= amount;
        (bool success,) = recipient.call{value: amount}("");
        if (!success) revert WithdrawalFailed();
        emit Withdrawn(msg.sender, recipient, amount);
    }

    /// @notice An administrator must remain available to arbitrate existing disputes.
    function renounceOwnership() public override onlyOwner {
        revert AdministratorRequired();
    }

    function _availableListing(uint256 listingId) private view returns (Listing storage listing) {
        listing = listings[listingId];
        if (listing.status != ListingStatus.Available) revert ListingUnavailable(listingId);
    }

    function _createOrder(uint256 listingId, uint256 expectedPrice) private returns (uint256 orderId) {
        Listing storage listing = _availableListing(listingId);
        if (listing.seller == msg.sender) revert OwnListing();
        if (listing.price != expectedPrice) revert PriceChanged(listingId);
        listing.status = ListingStatus.Reserved;
        orderId = nextOrderId++;
        orders[orderId] = Order(listingId, msg.sender, listing.seller, listing.price, OrderStatus.Custody);
        escrowed += listing.price;
        emit OrderCreated(orderId, listingId, msg.sender, listing.seller, listing.price);
    }

    function _orderInState(uint256 orderId, OrderStatus status) private view returns (Order storage order) {
        order = orders[orderId];
        if (order.status != status) revert InvalidOrderState(orderId);
    }

    function _settle(uint256 orderId, Order storage order, bool refundBuyer) private {
        address beneficiary = refundBuyer ? order.buyer : order.seller;
        order.status = refundBuyer ? OrderStatus.Refunded : OrderStatus.Released;
        listings[order.listingId].status = refundBuyer ? ListingStatus.Available : ListingStatus.Sold;
        escrowed -= order.price;
        totalClaimable += order.price;
        claimable[beneficiary] += order.price;
        emit OrderSettled(orderId, order.status, beneficiary, order.price);
    }
}
