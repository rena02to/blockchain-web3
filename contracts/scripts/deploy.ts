import { network } from "hardhat";
import { getAddress, isAddress, zeroAddress } from "viem";

const { viem, networkName } = await network.create();
const publicClient = await viem.getPublicClient();
const chainId = await publicClient.getChainId();
const [deployer] = await viem.getWalletClients();

const configuredAdmin = process.env.BLOCK_TRADE_ADMIN;
if (chainId !== 31337 && !configuredAdmin) {
  throw new Error("Defina BLOCK_TRADE_ADMIN com a carteira responsável pelas disputas.");
}
const admin = configuredAdmin ?? deployer.account.address;
if (!isAddress(admin) || getAddress(admin) === zeroAddress) {
  throw new Error("BLOCK_TRADE_ADMIN deve ser um endereço Ethereum válido e diferente de zero.");
}

const { contract: marketplace, deploymentTransaction } = await viem.sendDeploymentTransaction(
  "BlockTradeMarketplace", [getAddress(admin)],
);
const receipt = await publicClient.waitForTransactionReceipt({ hash: deploymentTransaction.hash });
if (receipt.status !== "success") throw new Error("A transação de deploy reverteu.");

console.log(JSON.stringify({
  network: networkName,
  chainId,
  contract: marketplace.address,
  administrator: await marketplace.read.owner(),
  deployTransaction: receipt.transactionHash,
  deployBlock: receipt.blockNumber.toString(),
}, null, 2));
