import { expect, use } from "chai";
import chaiAsPromised from "chai-as-promised";
import { getAddress, parseEventLogs, zeroAddress } from "viem";
import hre from "hardhat";
import { deployCasino } from "./helpers";

use(chaiAsPromised);

for (const kind of ["slots", "beacon"] as const) {
  describe(`${kind} ownership`, () => {
    it("only lets the owner nominate, replace and cancel a successor", async () => {
      const ctx = await deployCasino();
      const contract = await hre.viem.getContractAt("TwoStepOwnable", ctx[kind].address);
      const { owner, alice, bob, publicClient } = ctx;
      expect(await contract.read.owner()).to.equal(getAddress(owner.account.address));
      expect(await contract.read.pendingOwner()).to.equal(zeroAddress);
      await expect(contract.write.acceptOwnership({ account: alice.account })).to.be.rejectedWith("NotPendingOwner");
      await expect(contract.write.transferOwnership([alice.account.address], { account: alice.account })).to.be.rejectedWith("NotOwner");
      await expect(contract.write.cancelOwnershipTransfer({ account: alice.account })).to.be.rejectedWith("NotOwner");
      await expect(contract.write.transferOwnership([zeroAddress])).to.be.rejectedWith("ZeroOwner");

      const start = await contract.write.transferOwnership([alice.account.address]);
      const startReceipt = await publicClient.waitForTransactionReceipt({ hash: start });
      expect(parseEventLogs({ abi: contract.abi, logs: startReceipt.logs, eventName: "OwnerChanged" })).to.have.length(0);
      expect(parseEventLogs({ abi: contract.abi, logs: startReceipt.logs, eventName: "OwnershipTransferStarted" })[0].args)
        .to.deep.equal({ owner: getAddress(owner.account.address), pendingOwner: getAddress(alice.account.address) });
      expect(await contract.read.owner()).to.equal(getAddress(owner.account.address));
      expect(await contract.read.pendingOwner()).to.equal(getAddress(alice.account.address));
      await expect(contract.write.transferOwnership([zeroAddress])).to.be.rejectedWith("ZeroOwner");
      expect(await contract.read.pendingOwner()).to.equal(getAddress(alice.account.address));
      await contract.write.transferOwnership([bob.account.address]);
      await expect(contract.write.acceptOwnership({ account: alice.account })).to.be.rejectedWith("NotPendingOwner");
      const cancel = await contract.write.cancelOwnershipTransfer();
      const cancelled = await publicClient.waitForTransactionReceipt({ hash: cancel });
      expect(parseEventLogs({ abi: contract.abi, logs: cancelled.logs, eventName: "OwnershipTransferCancelled" })[0].args.pendingOwner)
        .to.equal(getAddress(bob.account.address));
      expect(await contract.read.pendingOwner()).to.equal(zeroAddress);
      await expect(contract.write.acceptOwnership({ account: bob.account })).to.be.rejectedWith("NotPendingOwner");
      expect(await contract.read.owner()).to.equal(getAddress(owner.account.address));
    });

    it("moves all owner privileges only when the nominee accepts", async () => {
      const ctx = await deployCasino();
      const contract = await hre.viem.getContractAt("TwoStepOwnable", ctx[kind].address);
      const { alice, bob, publicClient } = ctx;
      await contract.write.transferOwnership([alice.account.address]);

      if (kind === "slots") {
        await expect(ctx.slots.write.setLimits([1n, 2n], { account: alice.account })).to.be.rejectedWith("NotOwner");
        await expect(ctx.slots.write.withdrawHouse([1n], { account: alice.account })).to.be.rejectedWith("NotOwner");
        await ctx.slots.write.setLimits([1n, 2n]);
        await ctx.slots.write.withdrawHouse([1n]);
      } else {
        await expect(ctx.beacon.write.setRelayer([bob.account.address, true], { account: alice.account })).to.be.rejectedWith("NotOwner");
        await expect(ctx.beacon.write.setVerifier([bob.account.address], { account: alice.account })).to.be.rejectedWith("NotOwner");
        await ctx.beacon.write.setRelayer([bob.account.address, true]);
        await ctx.beacon.write.setVerifier([bob.account.address]);
      }

      const accepted = await contract.write.acceptOwnership({ account: alice.account });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: accepted });
      expect(parseEventLogs({ abi: contract.abi, logs: receipt.logs, eventName: "OwnerChanged" })[0].args.newOwner)
        .to.equal(getAddress(alice.account.address));
      expect(await contract.read.owner()).to.equal(getAddress(alice.account.address));
      expect(await contract.read.pendingOwner()).to.equal(zeroAddress);
      await expect(contract.write.acceptOwnership({ account: alice.account })).to.be.rejectedWith("NotPendingOwner");
      await expect(contract.write.transferOwnership([bob.account.address])).to.be.rejectedWith("NotOwner");
      if (kind === "slots") {
        await expect(ctx.slots.write.setLimits([2n, 3n])).to.be.rejectedWith("NotOwner");
        await expect(ctx.slots.write.withdrawHouse([1n])).to.be.rejectedWith("NotOwner");
        await ctx.slots.write.setLimits([2n, 3n], { account: alice.account });
        await ctx.slots.write.withdrawHouse([1n], { account: alice.account });
        expect(await ctx.slots.read.minBet()).to.equal(2n);
      } else {
        await expect(ctx.beacon.write.setRelayer([bob.account.address, false])).to.be.rejectedWith("NotOwner");
        await expect(ctx.beacon.write.setVerifier([zeroAddress])).to.be.rejectedWith("NotOwner");
        await ctx.beacon.write.setRelayer([bob.account.address, false], { account: alice.account });
        await ctx.beacon.write.setVerifier([zeroAddress], { account: alice.account });
        expect(await ctx.beacon.read.isRelayer([bob.account.address])).to.equal(false);
        expect(await ctx.beacon.read.verifier()).to.equal(zeroAddress);
      }
    });
  });
}
