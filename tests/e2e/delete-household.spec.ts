import { test, expect } from '@playwright/test'
import {
  DELETE_HOUSEHOLD_CONFIRM,
  DELETE_HOUSEHOLD_CONFIRM_TITLE,
  DELETE_HOUSEHOLD_LABEL,
  DELETE_HOUSEHOLD_TYPE_LABEL,
} from '../../src/lib/brand'
import { createAdminFamily } from '../db/fixtures'

test('Delete household stays locked until DELETE is typed', async ({ page }) => {
  const family = await createAdminFamily('e2e-delete-household')

  await page.goto('/login')
  await page.getByLabel('Email').fill(family.adminEmail)
  await page.getByLabel('Password').fill(family.adminPassword)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL('/')

  await page.goto('/settings')
  await page.getByRole('button', { name: DELETE_HOUSEHOLD_LABEL }).click()

  const sheet = page.getByRole('dialog', { name: DELETE_HOUSEHOLD_CONFIRM_TITLE })
  const confirm = sheet.getByRole('button', { name: DELETE_HOUSEHOLD_CONFIRM, exact: true })
  const typed = sheet.getByLabel(DELETE_HOUSEHOLD_TYPE_LABEL)
  await expect(confirm).toBeDisabled()

  await typed.fill('delet')
  await expect(confirm).toBeDisabled()
  await typed.press('Enter')
  await expect(sheet).toBeVisible()

  // Closing clears what was typed.
  await sheet.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: DELETE_HOUSEHOLD_LABEL }).click()
  await expect(typed).toHaveValue('')
  await expect(confirm).toBeDisabled()

  await typed.fill('delete')
  await expect(confirm).toBeEnabled()
  // Enter never deletes; only the button does.
  await typed.press('Enter')
  await expect(sheet).toBeVisible()
  await confirm.click()
  await expect(page).toHaveURL(/\/login/)
})
