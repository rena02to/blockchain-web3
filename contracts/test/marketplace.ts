import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress, keccak256, parseEther, toHex, zeroAddress, zeroHash } from "viem";

const { viem, networkHelpers } = await network.create();
const price = parseEther("0.085");
const evidence = keccak256(toHex("dispute-record-1"));

async function fixture() {
  const [admin, seller, buyer, outsider, secondSeller] = await viem.getWalletClients();
  const market = await viem.deployContract("BlockTradeMarketplace", [admin.account.address]);
  const client = await viem.getPublicClient();
  await market.write.createListing([price], { account: seller.account });
  return { market, client, admin, seller, buyer, outsider, secondSeller };
}

describe("BlockTradeMarketplace", () => {
  let state: Awaited<ReturnType<typeof fixture>>;
  beforeEach(async () => { state = await networkHelpers.loadFixture(fixture); });

  async function purchase() {
    await state.market.write.buy([1n, price], { account: state.buyer.account, value: price });
  }

  async function assertAccounting(escrowed: bigint, available: bigint) {
    assert.equal(await state.market.read.escrowed(), escrowed);
    assert.equal(await state.market.read.totalClaimable(), available);
    assert.equal(await state.client.getBalance({ address: state.market.address }), escrowed + available);
  }

  it("registers one administrator and rejects a zero administrator", async () => {
    assert.equal(getAddress(await state.market.read.owner()), getAddress(state.admin.account.address));
    await assert.rejects(viem.deployContract("BlockTradeMarketplace", [zeroAddress]), /OwnableInvalidOwner/);
  });

  it("allows only the seller to update and cancel an available listing", async () => {
    const { market, seller, outsider } = state;
    await assert.rejects(market.write.createListing([0n]), /InvalidPrice/);
    await assert.rejects(market.write.updateListing([1n, 0n], { account: seller.account }), /InvalidPrice/);
    await assert.rejects(market.write.updateListing([1n, price], { account: outsider.account }), /WrongSeller/);
    await assert.rejects(market.write.cancelListing([1n], { account: outsider.account }), /WrongSeller/);
    await viem.assertions.emitWithArgs(
      market.write.updateListing([1n, price * 2n], { account: seller.account }),
      market, "ListingUpdated", [1n, price * 2n],
    );
    await market.write.cancelListing([1n], { account: seller.account });
    await assert.rejects(market.write.buy([1n, price * 2n], { account: state.buyer.account, value: price * 2n }), /ListingUnavailable/);
  });

  it("rejects a missing listing, self purchase, stale price and incorrect payment", async () => {
    const { market, seller, buyer } = state;
    await assert.rejects(market.write.buy([999n, price], { account: buyer.account, value: price }), /ListingUnavailable/);
    await assert.rejects(market.write.buy([1n, price], { account: seller.account, value: price }), /OwnListing/);
    await assert.rejects(market.write.buy([1n, price - 1n], { account: buyer.account, value: price - 1n }), /PriceChanged/);
    for (const value of [0n, price - 1n, price + 1n]) {
      await assert.rejects(market.write.buy([1n, price], { account: buyer.account, value }), /IncorrectPayment/);
    }
    assert.equal((await market.read.listings([1n]))[2], 1);
    assert.equal(await market.read.nextOrderId(), 1n);
    await assertAccounting(0n, 0n);
  });

  it("holds ETH, emits the order event and prevents another buyer reserving the item", async () => {
    const { market, buyer, seller, outsider } = state;
    await viem.assertions.emitWithArgs(
      market.write.buy([1n, price], { account: buyer.account, value: price }),
      market, "OrderCreated", [1n, 1n, getAddress(buyer.account.address), getAddress(seller.account.address), price],
    );
    await assert.rejects(market.write.buy([1n, price], { account: outsider.account, value: price }), /ListingUnavailable/);
    await assert.rejects(market.write.updateListing([1n, price], { account: seller.account }), /ListingUnavailable/);
    await assert.rejects(market.write.cancelListing([1n], { account: seller.account }), /ListingUnavailable/);
    await assertAccounting(price, 0n);
  });

  it("lets only the buyer release and only the beneficiary withdraw the credited payment", async () => {
    const { market, seller, buyer, outsider, client } = state;
    await purchase();
    await assert.rejects(market.write.confirmReceipt([1n], { account: seller.account }), /WrongBuyer/);
    await assert.rejects(market.write.confirmReceipt([1n], { account: outsider.account }), /WrongBuyer/);
    await market.write.confirmReceipt([1n], { account: buyer.account });
    assert.equal((await market.read.orders([1n]))[4], 3);
    assert.equal((await market.read.listings([1n]))[2], 3);
    await assertAccounting(0n, price);
    await assert.rejects(market.write.withdraw([outsider.account.address], { account: outsider.account }), /NothingToWithdraw/);
    for (const recipient of [zeroAddress, market.address]) {
      await assert.rejects(market.write.withdraw([recipient], { account: seller.account }), /InvalidRecipient/);
    }
    const before = await client.getBalance({ address: outsider.account.address });
    await market.write.withdraw([outsider.account.address], { account: seller.account });
    assert.equal(await client.getBalance({ address: outsider.account.address }), before + price);
    assert.equal(await market.read.claimable([seller.account.address]), 0n);
    await assert.rejects(market.write.withdraw([seller.account.address], { account: seller.account }), /NothingToWithdraw/);
    await assert.rejects(market.write.confirmReceipt([1n], { account: buyer.account }), /InvalidOrderState/);
    await assertAccounting(0n, 0n);
  });

  it("allows voluntary seller refunds and keeps an old order closed after resale", async () => {
    const { market, seller, buyer, outsider } = state;
    await purchase();
    await assert.rejects(market.write.refund([1n], { account: buyer.account }), /WrongSeller/);
    await market.write.refund([1n], { account: seller.account });
    assert.equal(await market.read.claimable([buyer.account.address]), price);
    assert.equal((await market.read.listings([1n]))[2], 1);
    await market.write.buy([1n, price], { account: outsider.account, value: price });
    assert.equal((await market.read.orders([2n]))[4], 1);
    await assert.rejects(market.write.confirmReceipt([1n], { account: buyer.account }), /InvalidOrderState/);
    await assertAccounting(price, price);
  });

  for (const opener of ["buyer", "seller"] as const) {
    for (const refundBuyer of [true, false]) {
      it(opener + " opens a dispute and admin resolves " + (refundBuyer ? "a refund" : "a release"), async () => {
        const { market, buyer, seller, outsider, admin } = state;
        await purchase();
        await assert.rejects(market.write.openDispute([1n, evidence], { account: outsider.account }), /WrongParticipant/);
        await assert.rejects(market.write.openDispute([1n, zeroHash], { account: buyer.account }), /InvalidEvidence/);
        await assert.rejects(market.write.resolveDispute([1n, refundBuyer], { account: admin.account }), /InvalidOrderState/);
        await viem.assertions.emitWithArgs(
          market.write.openDispute([1n, evidence], { account: state[opener].account }),
          market, "DisputeOpened", [1n, getAddress(state[opener].account.address), evidence],
        );
        await assert.rejects(market.write.confirmReceipt([1n], { account: buyer.account }), /InvalidOrderState/);
        await assert.rejects(market.write.refund([1n], { account: seller.account }), /InvalidOrderState/);
        await assert.rejects(market.write.openDispute([1n, evidence], { account: buyer.account }), /InvalidOrderState/);
        for (const participant of [buyer, seller, outsider]) {
          await assert.rejects(market.write.resolveDispute([1n, refundBuyer], { account: participant.account }), /OwnableUnauthorizedAccount/);
        }
        await viem.assertions.emitWithArgs(
          market.write.resolveDispute([1n, refundBuyer], { account: admin.account }),
          market, "DisputeResolved", [1n, getAddress(admin.account.address), refundBuyer],
        );
        const beneficiary = refundBuyer ? buyer : seller;
        assert.equal(await market.read.claimable([beneficiary.account.address]), price);
        assert.equal(await market.read.claimable([admin.account.address]), 0n);
        await assert.rejects(market.write.resolveDispute([1n, refundBuyer], { account: admin.account }), /InvalidOrderState/);
        await assertAccounting(0n, price);
        await market.write.withdraw([beneficiary.account.address], { account: beneficiary.account });
        await assertAccounting(0n, 0n);
      });
    }
  }

  it("creates separate cart orders and settles different sellers independently", async () => {
    const { market, secondSeller, buyer, seller } = state;
    await market.write.createListing([price * 2n], { account: secondSeller.account });
    await market.write.buyBatch([[1n, 2n], [price, price * 2n]], { account: buyer.account, value: price * 3n });
    assert.equal(await market.read.nextOrderId(), 3n);
    await assertAccounting(price * 3n, 0n);
    await market.write.confirmReceipt([1n], { account: buyer.account });
    await market.write.refund([2n], { account: secondSeller.account });
    assert.equal(await market.read.claimable([seller.account.address]), price);
    assert.equal(await market.read.claimable([buyer.account.address]), price * 2n);
    await assertAccounting(0n, price * 3n);
  });

  it("rolls back the entire batch on stale prices, duplicates, unavailable items or wrong totals", async () => {
    const { market, buyer, secondSeller } = state;
    await market.write.createListing([price], { account: secondSeller.account });
    const invalidBatches = [
      { ids: [1n, 2n], prices: [price, price + 1n], value: price * 2n + 1n, error: /PriceChanged/ },
      { ids: [1n, 1n], prices: [price, price], value: price * 2n, error: /ListingUnavailable/ },
      { ids: [1n, 999n], prices: [price, price], value: price * 2n, error: /ListingUnavailable/ },
      { ids: [1n, 2n], prices: [price, price], value: price, error: /IncorrectPayment/ },
    ];
    for (const batch of invalidBatches) {
      await assert.rejects(market.write.buyBatch([batch.ids, batch.prices], { account: buyer.account, value: batch.value }), batch.error);
      assert.equal((await market.read.listings([1n]))[2], 1);
      assert.equal(await market.read.nextOrderId(), 1n);
      await assertAccounting(0n, 0n);
    }
    await assert.rejects(market.write.buyBatch([[], []], { account: buyer.account }), /InvalidBatch/);
    await assert.rejects(market.write.buyBatch([[1n], []], { account: buyer.account }), /InvalidBatch/);
    await assert.rejects(market.write.buyBatch([Array(21).fill(1n), Array(21).fill(price)], { account: buyer.account }), /InvalidBatch/);
  });

  it("keeps exactly one active admin through a two-step transfer and prevents renunciation", async () => {
    const { market, admin, outsider, buyer } = state;
    await purchase();
    await market.write.openDispute([1n, evidence], { account: buyer.account });
    await assert.rejects(market.write.renounceOwnership({ account: admin.account }), /AdministratorRequired/);
    await assert.rejects(market.write.transferOwnership([outsider.account.address], { account: buyer.account }), /OwnableUnauthorizedAccount/);
    await market.write.transferOwnership([outsider.account.address], { account: admin.account });
    await assert.rejects(market.write.resolveDispute([1n, true], { account: outsider.account }), /OwnableUnauthorizedAccount/);
    await assert.rejects(market.write.acceptOwnership({ account: buyer.account }), /OwnableUnauthorizedAccount/);
    await market.write.acceptOwnership({ account: outsider.account });
    await assert.rejects(market.write.resolveDispute([1n, true], { account: admin.account }), /OwnableUnauthorizedAccount/);
    await market.write.resolveDispute([1n, true], { account: outsider.account });
    assert.equal(getAddress(await market.read.owner()), getAddress(outsider.account.address));
  });

  it("rejects missing orders for every settlement route", async () => {
    const { market } = state;
    await assert.rejects(market.write.confirmReceipt([999n]), /InvalidOrderState/);
    await assert.rejects(market.write.refund([999n]), /InvalidOrderState/);
    await assert.rejects(market.write.openDispute([999n, evidence]), /InvalidOrderState/);
    await assert.rejects(market.write.resolveDispute([999n, true]), /InvalidOrderState/);
  });

  it("preserves credit after a failed withdrawal and prevents reentrant withdrawals", async () => {
    const { market, buyer, outsider } = state;
    const receiver = await viem.deployContract("WithdrawalReceiver", [market.address]);
    await receiver.write.createListing([price]);
    await market.write.buy([2n, price], { account: buyer.account, value: price });
    await market.write.confirmReceipt([1n], { account: buyer.account });
    await receiver.write.configure([true, false]);
    await assert.rejects(receiver.write.withdrawTo([receiver.address]), /WithdrawalFailed/);
    assert.equal(await market.read.claimable([receiver.address]), price);
    await assertAccounting(0n, price);

    await receiver.write.configure([false, true]);
    await receiver.write.withdrawTo([receiver.address]);
    assert.equal(await receiver.read.reentrySucceeded(), false);
    assert.equal(await state.client.getBalance({ address: receiver.address }), price);
    await assertAccounting(0n, 0n);

    await receiver.write.createListing([price]);
    await market.write.buy([3n, price], { account: buyer.account, value: price });
    await market.write.confirmReceipt([2n], { account: buyer.account });
    await receiver.write.configure([true, false]);
    await receiver.write.withdrawTo([outsider.account.address]);
    await assertAccounting(0n, 0n);
  });
});
