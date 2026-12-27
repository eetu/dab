import { expect, test } from "vitest";

import { fileIn, folderOf, usedFile } from "../src/folders";

test("a file's folder is all before its name, and nothing for the top one", () => {
  expect(folderOf("saab.json")).toBe("");
  expect(folderOf("cars/saab.json")).toBe("cars");
  expect(folderOf("cars/parts/wheel.json")).toBe("cars/parts");
  expect(fileIn("", "saab")).toBe("saab.json");
  expect(fileIn("cars/parts", "wheel")).toBe("cars/parts/wheel.json");
});

test("`use` means the sprite beside the one that says so, or else one elsewhere", () => {
  const files = ["cars/car.json", "city/wheel.json", "parts/wheel.json", "wheels.json"];
  expect(usedFile("wheel", "parts", files)).toBe("parts/wheel.json");
  expect(usedFile("wheel", "cars", files)).toBe("city/wheel.json");
  expect(usedFile("car", "", files)).toBe("cars/car.json");
  expect(usedFile("heel", "cars", files)).toBeNull();
});
