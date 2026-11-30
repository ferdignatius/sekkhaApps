import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, cleanup, waitFor } from "@testing-library/react"
import {
  StreakFlame,
  STREAK_BASE_ASSET_PATH,
  recolorStreakAnimationData,
  resolveStreakFlameMeta,
} from "../StreakFlame"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("StreakFlame", () => {
  it("resolves all 4 tiers using unified streak-big.json and maps dormant/starter/rising/milestone thresholds", () => {
    expect(resolveStreakFlameMeta(0, "inactive")).toMatchObject({
      tier: "dormant",
      level: 0,
      assetPath: STREAK_BASE_ASSET_PATH,
    })
    expect(resolveStreakFlameMeta(5, "paused")).toMatchObject({
      tier: "dormant",
      level: 0,
      assetPath: STREAK_BASE_ASSET_PATH,
    })
    expect(resolveStreakFlameMeta(3, "expired")).toMatchObject({
      tier: "dormant",
      level: 0,
      assetPath: STREAK_BASE_ASSET_PATH,
    })
    expect(resolveStreakFlameMeta(1, "active")).toMatchObject({
      tier: "starter",
      level: 1,
      assetPath: STREAK_BASE_ASSET_PATH,
    })
    expect(resolveStreakFlameMeta(2, "active")).toMatchObject({
      tier: "rising",
      level: 2,
      assetPath: STREAK_BASE_ASSET_PATH,
    })
    expect(resolveStreakFlameMeta(3, "active")).toMatchObject({
      tier: "rising",
      level: 2,
      assetPath: STREAK_BASE_ASSET_PATH,
    })
    expect(resolveStreakFlameMeta(4, "active")).toMatchObject({
      tier: "milestone",
      level: 3,
      assetPath: STREAK_BASE_ASSET_PATH,
    })
  })

  it("dynamically recolors streak-big.json per tier (Gray, Orange-Yellow, Red, Purple) without mutating source", () => {
    const bigJson = JSON.parse(
      readFileSync(resolve(process.cwd(), "public/streak-pack/streak-big.json"), "utf-8")
    )
    const dormant = recolorStreakAnimationData(bigJson, "dormant")
    const starter = recolorStreakAnimationData(bigJson, "starter")
    const rising = recolorStreakAnimationData(bigJson, "rising")
    const milestone = recolorStreakAnimationData(bigJson, "milestone")

    expect(JSON.stringify(dormant)).not.toBe(JSON.stringify(starter))
    expect(JSON.stringify(starter)).not.toBe(JSON.stringify(rising))
    expect(JSON.stringify(rising)).not.toBe(JSON.stringify(milestone))
  })

  it("recolors every fill and outline stop while preserving stop positions and opacity", () => {
    const stopData = [
      0, 1, 0, 1,
      0.45, 1, 0, 1,
      0.89, 1, 0, 1,
      0.92, 1, 0, 1,
      1, 1, 0, 1,
      0, 0.3, 1, 0.8,
    ]
    const gradient = (ty: "gf" | "gs") => ({ ty, g: { p: 5, k: { k: stopData } } })
    const artwork = [gradient("gs"), gradient("gf")]
    const dormant = recolorStreakAnimationData(artwork, "dormant")
    const rising = recolorStreakAnimationData(artwork, "rising")
    const [outline, fill] = dormant.map(({ g }) => g.k.k)

    expect(outline).toEqual(fill)
    expect(fill.slice(17, 20)).toEqual([0.9059, 0.898, 0.8941])
    expect(fill.filter((_, index) => index < 20 && index % 4 === 0)).toEqual([0, 0.45, 0.89, 0.92, 1])
    expect(fill.slice(20)).toEqual(stopData.slice(20))
    expect(recolorStreakAnimationData(artwork, "rising-deep")).not.toEqual(rising)
    expect(artwork[0].g.k.k[19]).toBe(1)
  })

  it("mounts animated SVG from /streak-pack/streak-big.json for both milestone and static dormant states", async () => {
    const bigJsonRaw = readFileSync(
      resolve(process.cwd(), "public/streak-pack/streak-big.json"),
      "utf-8"
    )
    const bigJson = JSON.parse(bigJsonRaw)
    expect(bigJson.layers[0].op).toBeGreaterThanOrEqual(bigJson.op)

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(bigJson),
      } as Response)

    render(<StreakFlame count={4} status="active" className="h-14 w-10" />)

    const wrapper = screen.getByTestId("streak-flame")
    expect(wrapper.getAttribute("data-streak-tier")).toBe("milestone")
    expect(wrapper.getAttribute("data-streak-animated")).toBe("timed")
    expect(wrapper.getAttribute("data-streak-milestone")).toBe("true")
    expect(wrapper.getAttribute("data-streak-asset")).toBe(STREAK_BASE_ASSET_PATH)

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(STREAK_BASE_ASSET_PATH)
      expect(wrapper.querySelector("svg")).not.toBeNull()
    })

    cleanup()

    render(<StreakFlame count={0} status="inactive" className="h-14 w-10" />)

    const dormantWrapper = screen.getByTestId("streak-flame")
    expect(dormantWrapper.getAttribute("data-streak-tier")).toBe("dormant")
    expect(dormantWrapper.getAttribute("data-streak-animated")).toBe("false")
    expect(dormantWrapper.getAttribute("data-streak-milestone")).toBe("false")
    expect(dormantWrapper.getAttribute("data-streak-asset")).toBe(STREAK_BASE_ASSET_PATH)

    await waitFor(() => {
      expect(dormantWrapper.querySelector("svg")).not.toBeNull()
    })
  })
})
