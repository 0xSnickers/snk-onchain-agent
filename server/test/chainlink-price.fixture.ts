import { Interface } from "ethers";

export const feedAbi = new Interface([
  "function decimals() view returns (uint8)",
  "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
]);
export const proxies = {
  bsc: "0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE",
  solana: "0x0E8a53DD9c13589df6382F13dA6B3Ec8F919B323",
};
export function feedResult(data: string, answer = 60000000000n, decimals = 8) {
  const method = feedAbi.parseTransaction({ data })!.name;
  return feedAbi.encodeFunctionResult(
    method,
    method === "decimals"
      ? [decimals]
      : [
          10n,
          answer,
          BigInt(Math.floor(Date.now() / 1000) - 10),
          BigInt(Math.floor(Date.now() / 1000) - 10),
          10n,
        ],
  );
}
