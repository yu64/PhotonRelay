import { test, expect } from "@playwright/test";
import { mockScreens as screens } from "../src/mockScreens";

// 全画面・全状態を撮って shots/<端末>/<名前>.png に置く。見た目の評価に使う。

for(const screen of screens)
{
  test(screen.name, async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if(m.type() === "error") errors.push(m.text());
    });
    await page.addInitScript(() => {
      Object.assign(window, { __mockNoDebug: true });
    });
    await page.goto("/#" + screen.path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main")).not.toBeEmpty();
    await page.screenshot({ path: `shots/${info.project.name}/${screen.name}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}
