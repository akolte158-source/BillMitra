import { describe, expect, it } from "vitest";
import { calculateGst } from "./gst";

describe("calculateGst", () => {
  it("calculates GST in integer paise and rounds to a paise", () => {
    expect(calculateGst(12000, 18)).toEqual({ taxablePaise: 12000, taxPaise: 2160, totalPaise: 14160 });
    expect(calculateGst(101, 5)).toEqual({ taxablePaise: 101, taxPaise: 5, totalPaise: 106 });
  });

  it("rejects invalid monetary inputs and tax rates", () => {
    expect(() => calculateGst(-1, 18)).toThrow(RangeError);
    expect(() => calculateGst(100, 101)).toThrow(RangeError);
  });
});
