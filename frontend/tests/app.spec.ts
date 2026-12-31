import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";

test("Persian dashboard, phone navigation and consent gates", async ({
  page,
}, info) => {
  const failures: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  await page.goto("/");
  await expect(page.getByText("اولین نماد خود را اضافه کنید")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: info.outputPath("desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: info.outputPath("mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "فهرست" }).click();
  await page.getByRole("button", { name: "آموزش مدل" }).click();
  await page.getByRole("button", { name: "افزودن نماد" }).click();
  await page.locator("button.date").click();
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(
    page.locator("option").filter({ hasText: "ژانویه" }).first(),
  ).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("grid")).not.toBeVisible();
  await page.getByRole("combobox", { name: "منبع داده" }).click();
  await page.getByRole("option", { name: "Yahoo Finance" }).click();
  await expect(
    page.getByRole("button", { name: "تأیید و دریافت از یاهو" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("dialog", { name: "افزودن داده‌های بازار" }),
  ).toBeVisible();
  expect(failures).toEqual([]);
});
test("offline CSV, features, one-batch checkpoints, comparison, report", async ({
  page,
}, info) => {
  const csv = execFileSync(
    ".venv/bin/python",
    [
      "-c",
      "from backend.tests.test_pipeline import sample; print(sample(130).to_csv(index=False))",
    ],
    { cwd: "..", env: process.env },
  );
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "افزودن نماد" }).click();
  await page.locator("#symbol").fill("TEST");
  await page
    .locator("#csv")
    .setInputFiles({ name: "TEST.csv", mimeType: "text/csv", buffer: csv });
  await page.getByRole("button", { name: "بررسی و ثبت داده‌ها" }).click();
  await expect(page.getByText("کیفیت کل مجموعه داده")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("history.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "مهندسی ویژگی‌ها" }).click();
  await page.getByText("SMA5", { exact: true }).click();
  await page.getByRole("button", { name: "آموزش مدل" }).click();
  const pick = async (name: string, label: string) => {
    await page.getByRole("combobox", { name, exact: true }).click();
    await page.getByRole("option", { name: label, exact: true }).click();
  };
  await page.locator("#epochs").fill("1");
  await pick("طول توالی", "7");
  await pick("اندازه لایه پنهان", "16");
  await pick("روش ارزیابی", "آزمون نهایی");
  await page.getByRole("button", { name: "محاسبه مدل مبنا" }).click();
  await expect(page.getByRole("cell", { name: "مدل مبنا" })).toBeVisible();
  for (const model of ["RNN", "LSTM"]) {
    if (model === "LSTM") await pick("انتخاب مدل", model);
    await page.getByRole("button", { name: "شروع آموزش" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "تأیید و اجرای آموزش" }).click();
    await expect(page.getByText("تکمیل شده")).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("link", { name: "ذخیره مدل" })).toBeVisible();
  }
  await page.getByRole("button", { name: "مقایسه مدل‌ها" }).click();
  await expect(page.getByRole("cell", { name: "LSTM" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "RNN" })).toBeVisible();
  await page.screenshot({
    path: info.outputPath("comparison.png"),
    fullPage: true,
  });
  await pick("نوع خطا", "توزیع خطا");
  await expect(
    page.getByText("تعداد پیش‌بینی‌ها", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "گزارش عملکرد" }).click();
  await pick("هم‌ترازی زمان", "فقط تاریخ‌های مشترک همه آزمایش‌ها");
  await expect(page.getByRole("link", { name: "گزارش علمی" })).toHaveCount(2);
  const url = await page
    .getByRole("link", { name: "گزارش علمی" })
    .first()
    .getAttribute("href");
  const report = await page.request.get(url!);
  expect(await report.text()).toContain("TEST");
  await page.getByRole("button", { name: "پیش‌بینی قیمت" }).click();
  await expect(page.getByText("تاریخ پیش‌بینی")).toBeVisible();
  expect(errors).toEqual([]);
});
