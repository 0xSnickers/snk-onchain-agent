const countBy = (items, key) =>
  items.reduce((out, item) => {
    out[item[key]] = (out[item[key]] ?? 0) + 1;
    return out;
  }, {});
export function stats(items) {
  return {
    total: items.length,
    directions: countBy(items, "direction"),
    sources: countBy(items, "source"),
    nonNull: Object.fromEntries(
      [
        "valueUsd",
        "tokenSymbol",
        "tokenName",
        "imageUrl",
        "tradeId",
        "quoteAmountUi",
        "priceQuote",
      ].map((key) => [
        key,
        {
          count: items.filter((e) => e[key] != null).length,
          total: items.length,
        },
      ]),
    ),
  };
}
export function safeCode(error) {
  return typeof error?.code === "string" &&
    /^(WATCH_[A-Z_]+|UPSTREAM_[A-Z_]+)$/.test(error.code)
    ? error.code
    : "WATCH_LOCAL_VALIDATION_OR_STORAGE_ERROR";
}
