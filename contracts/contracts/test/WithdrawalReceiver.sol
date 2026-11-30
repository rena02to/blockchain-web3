// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {BlockTradeMarketplace} from "../BlockTradeMarketplace.sol";

/// @dev Receiver used to test reverting withdrawals and reentrancy attempts.
contract WithdrawalReceiver {
    BlockTradeMarketplace public immutable marketplace;
    bool public rejectPayment;
    bool public reenter;
    bool public reentrySucceeded;

    constructor(BlockTradeMarketplace target) {
        marketplace = target;
    }

    function createListing(uint256 price) external {
        marketplace.createListing(price);
    }

    function configure(bool reject, bool attack) external {
        rejectPayment = reject;
        reenter = attack;
    }

    function withdrawTo(address payable recipient) external {
        marketplace.withdraw(recipient);
    }

    receive() external payable {
        require(!rejectPayment, "Receiver rejected payment");
        if (reenter) {
            (bool success,) = address(marketplace).call(
                abi.encodeCall(marketplace.withdraw, (payable(address(this))))
            );
            reentrySucceeded = success;
        }
    }
}
