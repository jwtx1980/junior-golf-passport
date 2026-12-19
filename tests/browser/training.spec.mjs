import { expect, test } from "@playwright/test";

const api = "https://znstslovujtpmydnrcxf.functions.supabase.co/passport-api/range-days";
const pixel = "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=";
const data = {
  lifetime: 300,
  media: { "hero.jpg": pixel, "shot-A.jpg": pixel, "shot-B.jpg": pixel },
  report: {
    session: { display_name: "Test", date: "2026-01-01", source: "Monitor" },
    coaching: { headline: "Good balance", strength: "High finish" },
    interpretation: { carry: "Simulated", warning: "Two warnings" },
    clubs: [{ name: "Driver", club: "D", n: 2, model_flagged_n: 2, carry_est_yd_p50: 80 }],
    quick_targets: [{ club: "D", target_yd: 85 }],
    shots: ["A", "B"].map(id => ({ id, club: "D", ball_mph: 78, model_outside_limits: ["speed"] })),
    pairs: [{ shot_ids: ["A", "B"], initial_frame: 80, title: "Two test shots" }],
    replay: { fps: 30, frame_min: 6, frame_max: 93, columns: 11, crop_xywh_px: [0,0,1,1],
      tile_px: [1,1], last_rest_frame: 60, first_trace_frame: 60 },
    traces: {}, captions: "WEBVTT", transcript: [],
    practice: { title: "Test", constants: ["effort"], order: ["normal", "down_one_inch"],
      ball_mph_min: 75, launch_deg_min: 12, launch_deg_max: 27, baseline_hit_ids: ["A"],
      baseline_attempts: 2, repeat_if_shorter_hits_at_least: 1 }
  }
};

test("a range link opens only its report, keeps the token in the fragment and scores locally", async ({ page }) => {
  await page.route(api + "/review", route => {
    expect(route.request().postDataJSON()).toEqual({ token: "sample-token" });
    expect(route.request().headers().authorization).toBeUndefined();
    return route.fulfill({ json: data });
  });
  await page.goto("/training/#review=sample-token");
  await expect(page.locator("#manage")).toBeHidden();
  await page.locator('[data-jump="replay"]').click();
  await expect(page.locator("#play")).toBeEnabled();
  await page.getByRole("button", {name:"At rest"}).click();
  await expect(page.locator("#time")).toHaveText("2.00 s");
  await page.locator("#scrub").press("ArrowRight");
  await expect(page.locator("#time")).toHaveText("2.03 s");
  await page.locator('[data-jump="practice"]').click();
  await page.locator("#scorecard summary").click();
  const inputs = page.locator("#rows input");
  for (const [i, value] of ["74","12","75","27"].entries()) await inputs.nth(i).fill(value);
  await expect(page.locator("#result")).toContainText("Repeat");
  await inputs.first().fill("75");
  await expect(page.locator("#result")).toContainText("Stay");
  await inputs.first().fill("");
  await expect(page.locator("#result")).toContainText("Complete");
  expect(page.url()).toMatch(/\/training\/#review=sample-token$/);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy();
});

test("a revoked link exposes no session", async ({ page }) => {
  await page.route(api + "/review", route => route.fulfill({ status: 404, json: {} }));
  await page.goto("/training/#review=revoked");
  await expect(page.locator("#notice")).toContainText("expired or revoked");
  await expect(page.locator("#review")).toBeHidden();
  await expect(page.locator("#manage")).toBeHidden();
});

test("owner creates and revokes a link scoped to this session", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("sb-znstslovujtpmydnrcxf-auth-token", JSON.stringify({
      access_token: "test-owner", refresh_token: "test-refresh",
      expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600,
      token_type: "bearer", user: { id: "owner", role: "authenticated" }
    }));
  });
  await page.route(api + "/**", route => {
    expect(route.request().headers().authorization).toBe("Bearer test-owner");
    const path = route.request().url().slice(api.length);
    if (path === "/review") return route.fulfill({ json: { ...data, links: [] } });
    if (path === "/123/links") return route.fulfill({ json: {
      token: "new-token", link: { id: "456", label: "Coach", expires_at: "2027-01-01" }
    }});
    expect(path).toBe("/123/links/456/revoke");
    return route.fulfill({ json: { revoked: true } });
  });
  await page.goto("/training/?session=123");
  await page.locator("#manage").click();
  await page.locator("#label").fill("Coach");
  await page.getByRole("button", { name: "Create link" }).click();
  await expect(page.locator("#url")).toHaveValue(/\/training\/#review=new-token$/);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.locator("#share-status")).toHaveText("Link revoked.");
  await expect(page.locator("#url")).toBeHidden();
});
