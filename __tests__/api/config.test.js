import { devBaseUrl, PROD_API_URL, DEV_API_PORT } from "../../api/config";

// The backend is picked by the bundle, never by editing a file: the dev server
// talks to the local test backend, a published bundle to production.
describe("api/config devBaseUrl", () => {
  it("points the dev server at the local test backend", () => {
    expect(DEV_API_PORT).toBe(3012);
    expect(devBaseUrl({ platform: "ios" })).toBe("http://localhost:3012");
    expect(devBaseUrl({ platform: "web" })).toBe("http://localhost:3012");
  });

  it("reaches the host machine as 10.0.2.2 from the Android emulator", () => {
    expect(devBaseUrl({ platform: "android" })).toBe("http://10.0.2.2:3012");
  });

  it("can aim at another address, trailing slash dropped", () => {
    expect(
      devBaseUrl({ platform: "android", override: " http://192.168.1.20:3012/ " }),
    ).toBe("http://192.168.1.20:3012");
    expect(devBaseUrl({ platform: "ios", override: "  " })).toBe(
      "http://localhost:3012",
    );
  });
});

describe("api/config BASE_URL", () => {
  const realDev = global.__DEV__;
  const realOverride = process.env.EXPO_PUBLIC_API_URL;

  afterEach(() => {
    global.__DEV__ = realDev;
    if (realOverride === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = realOverride;
  });

  function loadBaseUrl({ dev, override }) {
    global.__DEV__ = dev;
    if (override === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = override;
    let url;
    jest.isolateModules(() => {
      url = require("../../api/config").BASE_URL;
    });
    return url;
  }

  it("is never production under the dev server", () => {
    const url = loadBaseUrl({ dev: true });
    expect(url).toMatch(/^http:\/\/(localhost|10\.0\.2\.2):3012$/);
  });

  it("is production once __DEV__ is off, whatever the environment says", () => {
    expect(PROD_API_URL).toBe("https://task-at-hand-be.vercel.app");
    expect(loadBaseUrl({ dev: false })).toBe(PROD_API_URL);
    expect(
      loadBaseUrl({ dev: false, override: "http://localhost:3012" }),
    ).toBe(PROD_API_URL);
  });
});
