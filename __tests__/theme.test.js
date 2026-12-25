import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..");
const sources = ["components", "screens"].flatMap((dir) =>
  fs
    .readdirSync(path.join(ROOT, dir), { recursive: true })
    .filter((f) => f.endsWith(".js"))
    .map((f) => path.join(dir, f)),
);

/** `const X = …` at the top of a file, up to where it ends. */
const topLevel = (code) =>
  code
    .split(/^(?=\S)/m)
    .reduce((parts, part) => {
      if (/^[}\])]/.test(part) && parts.length > 0) parts[parts.length - 1] += part;
      else parts.push(part);
      return parts;
    }, [])
    .filter((part) => /^(export )?const \w+ = (?!\(|function|async|React\.|forwardRef|\w+ =>)/.test(part));

describe("both themes", () => {
  it.each(sources)("%s follows a switch", (file) => {
    const code = fs.readFileSync(path.join(ROOT, file), "utf8");
    const fixed = topLevel(code)
      .filter((part) => /\b(colors|tints)\.|\.\.\.type\b|\btype\.\w/.test(part))
      .filter((part) => !/= themed\(/.test(part))
      // The sunrise looks the same in both
      .filter((part) => !part.includes("colors.skyInk"));
    expect(fixed).toEqual([]);
  });
});
