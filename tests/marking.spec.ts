import { test, expect } from '@playwright/test'

function todayLocalYMD() {
  const d = new Date()
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const TEST_DATE = '2099-01-01'

test('login and mark via keyboard and swipe', async ({ page }) => {
  // Login
  await page.goto('/login')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('testpass')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/classes$/)

  // Go to marking for class 1
  await page.goto('/class/1/mark?date=' + TEST_DATE)

  // Focus swipe deck and press ArrowRight to mark present
  await page.focus('div[aria-label="Swipe deck"]')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('Marked present')).toBeVisible()

  // It auto-advanced; simulate swipe up for late on next student
  const box = await page.locator('div[aria-label="Swipe deck"] .rounded-2xl').boundingBox()
  if (box) {
    await page.mouse.move(box.x + box.width/2, box.y + box.height/2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width/2, box.y + 10)
    await page.mouse.up()
  }

  // Check counts on summary page
  await page.goto('/class/1/summary?date=' + TEST_DATE)
  await expect(page.getByText('Present 1')).toBeVisible()
  await expect(page.getByText('Late 1')).toBeVisible()
})

