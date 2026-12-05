import {
  WatchProfileProvider,
  cleanTwitterUsername,
  resolvePublicAvatarUrl,
} from "../src/modules/watch/watch-profile.provider";

describe("WatchProfileProvider KOL avatar & X handle resolution", () => {
  it("maps GMGN twitter_username to public unavatar URL and rejects Cloudflare-blocked gmgn.ai avatar hosts", () => {
    expect(cleanTwitterUsername("@CookerFlips")).toBe("CookerFlips");
    expect(cleanTwitterUsername("bad handle!")).toBeNull();
    expect(
      resolvePublicAvatarUrl(
        "https://gmgn.ai/defi/images/twitter/abc.jpg",
        "CookerFlips",
      ),
    ).toBe("https://unavatar.io/x/CookerFlips");
    expect(
      resolvePublicAvatarUrl(
        "https://gmgn.ai/defi/images/twitter/abc.jpg",
        null,
      ),
    ).toBeNull();
    expect(
      resolvePublicAvatarUrl("https://pbs.twimg.com/profile_images/1.jpg", null),
    ).toBe("https://pbs.twimg.com/profile_images/1.jpg");
  });

  it("parses gmgn-cli portfolio stats JSON safely and degrades to null on CLI failure", async () => {
    const provider = new WatchProfileProvider();
    provider.exec = (_file, args, _opts, cb) => {
      expect(args).toEqual([
        "portfolio",
        "stats",
        "--chain",
        "sol",
        "--wallet",
        "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6",
        "--period",
        "7d",
        "--raw",
      ]);
      cb(
        null,
        JSON.stringify({
          common: {
            avatar: "https://gmgn.ai/defi/images/twitter/4727.jpg",
            twitter_username: "CookerFlips",
            twitter_name: "Cooker.hl | 版本之子",
          },
        }),
        "",
      );
    };

    const profile = await provider.lookup(
      "solana",
      "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6",
    );
    expect(profile).toEqual({
      avatarUrl: "https://unavatar.io/x/CookerFlips",
      twitterUsername: "CookerFlips",
      twitterName: "Cooker.hl | 版本之子",
    });

    // CLI errors degrade to null without throwing.
    provider.exec = (_file, _args, _opts, cb) => {
      cb(new Error("cli failed"), "", "network timeout");
    };
    expect(await provider.lookup("bsc", "0x" + "1".repeat(40))).toBeNull();
  });
});
