import { test, expect, type Page } from '@playwright/test'
import { addMember, createAdminFamily, insertBucket, serviceClient, userClient } from '../db/fixtures'

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL('/')
}

test('an admin builds a plan; a shared member sees it read-only', async ({ browser }) => {
  const family = await createAdminFamily('e2e-plan')
  const pageErrors: string[] = []

  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  admin.on('pageerror', (err) => pageErrors.push(err.message))
  await signIn(admin, family.adminEmail, family.adminPassword)

  // First visit: one line and one action.
  await admin.getByRole('tab', { name: 'Plan' }).click()
  await expect(admin.getByText('Start your plan with your pay.')).toBeVisible()
  await admin.getByRole('button', { name: 'Add income' }).click()

  const addIncome = admin.getByRole('dialog', { name: 'Add income' })
  const addButton = addIncome.getByRole('button', { name: 'Add', exact: true })
  await expect(addButton).toBeDisabled()
  await addIncome.getByLabel('Name').fill('Salary')
  await addIncome.getByLabel('Gross amount').fill('120000')
  await addIncome.getByRole('button', { name: 'Yearly' }).click()
  await addButton.click()
  await expect(addIncome).toBeHidden()

  // The income converts into every column, and the starter Withheld lines arrive.
  await expect(admin.getByRole('button', { name: 'Salary, Monthly, $10,000.00' })).toBeVisible()
  await expect(admin.getByRole('button', { name: 'Medicare, details' })).toBeVisible()

  // Tap a cell, type, Enter: that column becomes the line's input.
  await admin.getByRole('button', { name: /^Medicare, Twice a month,/ }).click()
  const cell = admin.getByRole('textbox', { name: 'Medicare, Twice a month' })
  await cell.fill('100')
  await cell.press('Enter')
  await expect(admin.getByRole('button', { name: 'Medicare, Monthly, $200.00' })).toBeVisible()

  // Invalid text keeps the cell open and marked; Escape cancels and returns focus.
  await admin.getByRole('button', { name: /^Dental insurance, Monthly,/ }).click()
  const dental = admin.getByRole('textbox', { name: 'Dental insurance, Monthly' })
  await dental.fill('abc')
  await dental.press('Enter')
  await expect(dental).toHaveAttribute('aria-invalid', 'true')
  await dental.press('Escape')
  await expect(dental).toBeHidden()
  await expect(admin.getByRole('button', { name: /^Dental insurance, Monthly,/ })).toBeFocused()

  // Clearing a cell and leaving it cancels instead of erroring.
  await admin.getByRole('button', { name: /^Dental insurance, Monthly,/ }).click()
  await dental.fill('')
  await dental.press('Enter')
  await expect(dental).toBeHidden()
  await expect(admin.getByRole('button', { name: 'Dental insurance, Monthly, $0.00' })).toBeVisible()

  // Unplanned = $10,000 − $200 a month.
  const unplanned = admin.getByRole('row').filter({ hasText: 'Unplanned' })
  await expect(unplanned).toContainText('$9,800.00')

  // A shared member sees the same plan, with nothing editable.
  const member = await addMember(family.familyId, 'member', 'Partner')
  const memberContext = await browser.newContext()
  const shared = await memberContext.newPage()
  shared.on('pageerror', (err) => pageErrors.push(err.message))
  await signIn(shared, member.email, member.password)
  await shared.getByRole('tab', { name: 'Plan' }).click()
  await expect(shared.getByRole('row').filter({ hasText: 'Unplanned' })).toContainText('$9,800.00')
  await expect(shared.getByRole('button', { name: /^Add line to/ })).toHaveCount(0)
  // Read-only: a number doesn't open to edit, it adds up (in a pill with no lock).
  const medicare = shared.getByRole('button', { name: /^Medicare, Monthly/ })
  await expect(medicare).toHaveAttribute('aria-pressed', 'false')
  await medicare.click()
  await expect(shared.getByRole('textbox')).toHaveCount(0)
  const sharedBar = shared.getByRole('group', { name: 'Plan editing' })
  await expect(sharedBar).toContainText('1 selected')
  await expect(sharedBar.getByRole('button', { name: 'Lock editing' })).toHaveCount(0)

  expect(pageErrors).toEqual([])
  await adminContext.close()
  await memberContext.close()
})

test('a child never gets the Plan tab', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-child')
  const child = await addMember(family.familyId, 'child', 'Kid')
  await signIn(page, child.email, child.password)
  await expect(page.getByRole('tab', { name: 'Plan' })).toHaveCount(0)
  await page.goto('/?tab=plan')
  await expect(page.getByRole('table', { name: 'Plan' })).toHaveCount(0)
})

test('linking an Auto-bucket rule: the plan sets its amounts and the editor locks them', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-link')
  const svc = serviceClient()
  const groceries = await insertBucket(svc, family.familyId, 'Groceries', null)
  const { error: ruleError } = await svc.from('auto_organizes').insert({
    family_id: family.familyId,
    name: 'Payday',
    created_by_member_id: family.adminMemberId,
    auto_organize_type: 'monthly',
    days_of_month: [5, 20],
  } as never)
  expect(ruleError).toBeNull()

  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await admin.rpc('add_plan_line', { p_section: 'buckets', p_unit: 'two_weeks', p_amount_cents: 40_000, p_bucket_id: groceries })

  await page.getByRole('tab', { name: 'Plan' }).click()
  await page.getByRole('button', { name: 'Link to Auto-bucket' }).click()
  await page.getByRole('dialog', { name: 'Auto-bucket' }).getByRole('combobox').selectOption({ index: 1 }) // the only linkable rule
  const confirm = page.getByRole('dialog', { name: 'Link Payday?' })
  await expect(confirm).toContainText('Its buckets and amounts will come from your plan.')
  await confirm.getByRole('button', { name: 'Link', exact: true }).click()

  // $400 every 2 weeks → $433.33 per twice-a-month run, shown in the ⚡ column.
  const linkSheet = page.getByRole('dialog', { name: 'Auto-bucket' })
  await expect(linkSheet).toContainText('$433.33')
  await linkSheet.getByRole('button', { name: 'Open in Auto-bucket' }).click()

  await expect(page.getByRole('button', { name: 'Plan', exact: true })).toBeVisible() // the PLAN chip
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const editor = page.getByRole('dialog').last()
  await expect(editor.getByRole('button', { name: 'Set in Plan' })).toBeVisible()
  await expect(editor).toContainText('$433.33')
  await expect(editor.locator('input[inputmode="decimal"]')).toHaveCount(0)
})

test('linking a rule to a plan with only income keeps the rule: its buckets are copied into the plan', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-link-copy')
  const svc = serviceClient()
  const groceries = await insertBucket(svc, family.familyId, 'Groceries', null)
  const gas = await insertBucket(svc, family.familyId, 'Gas', null)
  const { data: rule, error: ruleError } = await svc
    .from('auto_organizes')
    .insert({
      family_id: family.familyId,
      name: 'Payday',
      created_by_member_id: family.adminMemberId,
      auto_organize_type: 'monthly',
      days_of_month: [7, 22],
    } as never)
    .select('id')
    .single()
  expect(ruleError).toBeNull()
  const { error: linesError } = await svc.from('auto_organize_lines').insert([
    { auto_organize_id: rule!.id, bucket_id: groceries, amount: 433.33, sort_order: 0 },
    { auto_organize_id: rule!.id, bucket_id: gas, amount: 60, sort_order: 1 },
  ] as never)
  expect(linesError).toBeNull()

  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })

  await page.getByRole('tab', { name: 'Plan' }).click()
  await page.getByRole('button', { name: 'Link to Auto-bucket' }).click()
  await page.getByRole('dialog', { name: 'Auto-bucket' }).getByRole('combobox').selectOption({ index: 1 })
  const confirm = page.getByRole('dialog', { name: 'Link Payday?' })
  await expect(confirm).toContainText('Its 2 buckets and their amounts will be copied into your plan.')
  await confirm.getByRole('button', { name: 'Link', exact: true }).click()

  // The rule moves exactly what it did before, now set from the plan.
  const linkSheet = page.getByRole('dialog', { name: 'Auto-bucket' })
  await expect(linkSheet).toContainText('$493.33')
  await linkSheet.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Groceries, Twice a month, $433.33' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gas, Monthly, $120.00' })).toBeVisible()
  const { data: lines } = await svc
    .from('auto_organize_lines')
    .select('bucket_id, amount')
    .eq('auto_organize_id', rule!.id)
    .order('sort_order')
  expect((lines ?? []).map((l) => [l.bucket_id, Number(l.amount)])).toEqual([
    [groceries, 433.33],
    [gas, 60],
  ])
})

test('an admin reorders lines: long-press drag, grip drag, and Move up from the line sheet', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-reorder')
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  for (const name of ['Mortgage', 'Electric', 'Phone']) {
    await admin.rpc('add_plan_line', { p_section: 'bills', p_name: name, p_unit: 'month', p_amount_cents: 10_000 })
  }
  const billOrder = async () => {
    const { data } = await serviceClient()
      .from('plan_lines')
      .select('name')
      .eq('family_id', family.familyId)
      .eq('section', 'bills')
      .order('sort_order')
    return (data ?? []).map((l) => l.name)
  }

  await page.getByRole('tab', { name: 'Plan' }).click()
  const phone = page.getByRole('button', { name: 'Phone, details' })
  const mortgage = page.getByRole('button', { name: 'Mortgage, details' })
  await expect(phone).toBeVisible()

  // Hold Phone's name, then drag it above Mortgage.
  await phone.scrollIntoViewIfNeeded()
  const from = (await phone.boundingBox())!
  const to = (await mortgage.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(550)
  await page.mouse.move(to.x + to.width / 2, to.y + 4, { steps: 12 })
  await page.mouse.up()
  await expect.poll(billOrder).toEqual(['Phone', 'Mortgage', 'Electric'])
  await expect(page.getByRole('dialog')).toHaveCount(0) // a drag never opens the line

  // A tap still opens the line; Move up applies right away and the sheet stays open.
  await page.getByRole('button', { name: 'Electric, details' }).click()
  const sheet = page.getByRole('dialog', { name: 'Edit line' })
  await sheet.getByRole('button', { name: 'Move up' }).click()
  await expect.poll(billOrder).toEqual(['Phone', 'Electric', 'Mortgage'])
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: 'Move up' }).click()
  await expect.poll(billOrder).toEqual(['Electric', 'Phone', 'Mortgage'])
  await expect(sheet.getByRole('button', { name: 'Move up' })).toBeDisabled()

  // Keyboard: Enter on a line's name opens it.
  await sheet.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Mortgage, details' }).focus()
  await page.keyboard.press('Enter')
  const opened = page.getByRole('dialog', { name: 'Edit line' })
  await expect(opened).toBeVisible()
  await opened.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // The grip drags at once, no hold. Only sections with 2+ lines have grips.
  const grip = (name: string) => page.getByRole('row').filter({ hasText: name }).locator('[data-reorder-grip]')
  await expect(grip('Salary').locator('svg')).toHaveCount(0)
  const gripFrom = (await grip('Mortgage').boundingBox())!
  const gripTo = (await page.getByRole('button', { name: 'Electric, details' }).boundingBox())!
  await page.mouse.move(gripFrom.x + gripFrom.width / 2, gripFrom.y + gripFrom.height / 2)
  await page.mouse.down()
  await page.mouse.move(gripFrom.x + gripFrom.width / 2, gripTo.y + 4, { steps: 12 })
  await page.mouse.up()
  await expect.poll(billOrder).toEqual(['Mortgage', 'Electric', 'Phone'])
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a note can be written while adding a line; a Buckets line’s note is its bucket’s', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-add-note')
  const svc = serviceClient()
  const groceries = await insertBucket(svc, family.familyId, 'Groceries', null)
  await svc.from('buckets').update({ notes: 'Costco runs count here' } as never).eq('id', groceries)
  await insertBucket(svc, family.familyId, 'Gas', null)
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await page.getByRole('tab', { name: 'Plan' }).click()

  // A bill: the note is saved with the line.
  await page.getByRole('button', { name: 'Add line to Bills' }).click()
  const addBill = page.getByRole('dialog', { name: 'Add bill' })
  await addBill.getByLabel('Name').fill('Electric')
  await addBill.getByLabel('Amount').fill('120')
  await addBill.getByLabel('Note').fill('Due the 3rd')
  await addBill.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(addBill).toBeHidden()
  await page.getByRole('button', { name: 'Electric, details' }).click()
  const editLine = page.getByRole('dialog', { name: 'Edit line' })
  await expect(editLine.getByLabel('Note')).toHaveValue('Due the 3rd')
  // A tap outside closes it while nothing has changed, never once something has.
  const outside = { position: { x: 5, y: 5 } }
  await editLine.click(outside)
  await expect(editLine).toBeHidden()
  await page.getByRole('button', { name: 'Electric, details' }).click()
  await editLine.getByLabel('Note').fill('Due the 5th')
  await editLine.click(outside)
  await expect(editLine.getByLabel('Note')).toHaveValue('Due the 5th')
  await editLine.getByRole('button', { name: 'Close' }).click()
  await expect(editLine).toBeHidden()

  // An existing bucket shows its note; editing it here updates the bucket.
  await page.getByRole('button', { name: 'Add line to Buckets' }).click()
  const addBucket = page.getByRole('dialog', { name: 'Add bucket' })
  const bucketSelect = addBucket.getByRole('combobox', { name: 'Bucket' })
  await bucketSelect.selectOption({ label: 'Groceries' })
  await expect(addBucket.getByLabel('Bucket note')).toHaveValue('Costco runs count here')
  await addBucket.getByLabel('Bucket note').fill('Costco and farmers market')
  await addBucket.getByLabel('Amount').fill('400')
  await addBucket.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(addBucket).toBeHidden()

  // A new bucket is created with the note.
  await page.getByRole('button', { name: 'Add line to Buckets' }).click()
  await bucketSelect.selectOption({ label: 'New bucket' })
  await expect(addBucket.getByLabel('Bucket note')).toHaveValue('')
  await addBucket.getByLabel('New bucket name').fill('Vacation')
  await addBucket.getByLabel('Amount').fill('50')
  await addBucket.getByLabel('Bucket note').fill('Beach in June')
  await addBucket.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(addBucket).toBeHidden()

  await expect
    .poll(async () => {
      const { data } = await svc.from('buckets').select('name, notes').eq('family_id', family.familyId).order('name')
      return data
    })
    .toEqual([
      { name: 'Gas', notes: null },
      { name: 'Groceries', notes: 'Costco and farmers market' },
      { name: 'Vacation', notes: 'Beach in June' },
    ])
  const { data: bucketLines } = await svc.from('plan_lines').select('notes').eq('family_id', family.familyId).eq('section', 'buckets')
  expect(bucketLines?.map((l) => l.notes)).toEqual([null, null]) // the note lives on the bucket
})

test('an admin can lock editing on this device, and unlock it', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-lock')
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await page.getByRole('tab', { name: 'Plan' }).click()
  await expect(page.getByRole('button', { name: 'Salary, Monthly, $10,000.00' })).toBeVisible()

  const bar = page.getByRole('group', { name: 'Plan editing' })
  const lockButton = bar.getByRole('button', { name: 'Lock editing' })
  await expect(lockButton).toHaveAttribute('aria-pressed', 'false')
  // The name column is a fixed width, so a name that starts in the same place
  // has the same room: the lock never rewraps names and jumps the page.
  const salaryName = page.getByRole('rowheader').getByText('Salary', { exact: true }).first()
  const unlockedX = (await salaryName.boundingBox())?.x
  // Section headers keep the room of their + too, so nothing below moves up.
  // Measured in the page (not the viewport) once the layout has settled.
  const notesRegion = page.getByRole('region', { name: 'Notes' })
  const notesTop = () => notesRegion.evaluate((el) => el.getBoundingClientRect().top + window.scrollY)
  const settledNotesTop = async () => {
    let last = await notesTop()
    await expect
      .poll(async () => {
        const now = await notesTop()
        const settled = now === last
        last = now
        return settled
      })
      .toBe(true)
    return last
  }
  const unlockedNotesY = await settledNotesTop()
  await lockButton.click()
  await expect(lockButton).toHaveAttribute('aria-pressed', 'true')
  expect(unlockedX).toBeDefined()
  expect((await salaryName.boundingBox())?.x).toBe(unlockedX)
  // Within a pixel: sub-pixel easing above can still be settling. The jump was 8px.
  expect(Math.abs((await settledNotesTop()) - unlockedNotesY)).toBeLessThan(1)
  // Locked, the pill is just the lock and Draft (no undo or redo).
  await expect(bar.getByRole('button')).toHaveCount(2)
  await expect(bar.getByRole('button', { name: 'Start a draft' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Add line to/ })).toHaveCount(0)
  // A number no longer opens to edit: it toggles into a running total.
  await expect(page.getByRole('button', { name: 'Salary, Monthly, $10,000.00' })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: 'Salary' })).toContainText('$10,000.00')
  await expect(page.getByRole('table').locator('[data-reorder-grip] svg')).toHaveCount(0)
  // The household notes under the plan stay editable.
  const notes = page.getByRole('region', { name: 'Notes' })
  await notes.getByRole('button', { name: 'Add notes' }).click()
  const notesSheet = page.getByRole('dialog', { name: 'Notes' })
  await notesSheet.getByRole('textbox', { name: 'Notes' }).fill('Written while locked')
  await notesSheet.getByRole('button', { name: 'Save' }).click()
  await expect(notesSheet).toBeHidden()
  await expect(notes).toContainText('Written while locked')
  await expect(notes.getByRole('button', { name: 'Edit' })).toBeVisible()

  // It stays locked after a reload (a per-device preference).
  await page.reload()
  await expect(lockButton).toHaveAttribute('aria-pressed', 'true')

  await lockButton.click()
  await expect(bar.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Salary, Monthly, $10,000.00' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add line to Bills' })).toBeVisible()
})

test('leaving an open cell untouched never undoes the other person’s change', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-stale-cell')
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  const { data: groceries } = await admin.rpc('add_plan_line', {
    p_section: 'bills', p_name: 'Groceries', p_unit: 'month', p_amount_cents: 80_000,
  })
  await page.getByRole('tab', { name: 'Plan' }).click()

  // Open the cell, then the other person changes the same line.
  await page.getByRole('button', { name: 'Groceries, Monthly, $800.00' }).click()
  const cell = page.getByRole('textbox', { name: 'Groceries, Monthly' })
  await expect(cell).toBeFocused()
  await admin.rpc('set_plan_line_amount', { p_line_id: groceries as string, p_unit: 'month', p_amount_cents: 90_000 })
  await page.waitForTimeout(1500) // realtime brings the new value in underneath

  // Leaving without typing stores nothing: their $900 stays.
  await cell.press('Tab')
  await expect(cell).toBeHidden()
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $900.00' })).toBeVisible()
  const { data } = await serviceClient().from('plan_lines').select('amount_cents').eq('id', groceries as string).single()
  expect(Number(data?.amount_cents)).toBe(90_000)
})

test('household notes under the plan: admins write, shared members read', async ({ browser }) => {
  const family = await createAdminFamily('e2e-plan-notes')
  const adminCtx = await browser.newContext()
  const page = await adminCtx.newPage()
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await page.getByRole('tab', { name: 'Plan' }).click()

  const notes = page.getByRole('region', { name: 'Notes' })
  await notes.getByRole('button', { name: 'Add notes' }).click()
  const sheet = page.getByRole('dialog', { name: 'Notes' })
  await sheet.getByRole('textbox', { name: 'Notes' }).fill('Mortgage autopays from checking on the 1st.\nLife insurance policy is in the safe.')
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toBeHidden()
  await expect(notes).toContainText('Life insurance policy is in the safe.')
  await expect(notes.getByRole('button', { name: 'Edit' })).toBeVisible()

  const member = await addMember(family.familyId, 'member', 'Partner')
  const memberCtx = await browser.newContext()
  const shared = await memberCtx.newPage()
  await signIn(shared, member.email, member.password)
  await shared.getByRole('tab', { name: 'Plan' }).click()
  const sharedNotes = shared.getByRole('region', { name: 'Notes' })
  await expect(sharedNotes).toContainText('Mortgage autopays from checking on the 1st.')
  await expect(sharedNotes.getByRole('button')).toHaveCount(0)
  await adminCtx.close()
  await memberCtx.close()
})

test('locked, tapped numbers add up in the pill beside the lock', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-locked-sum')
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await admin.rpc('add_plan_line', { p_section: 'bills', p_name: 'Rent', p_unit: 'month', p_amount_cents: 150_000 })
  await admin.rpc('add_plan_line', { p_section: 'bills', p_name: 'Phone', p_unit: 'month', p_amount_cents: 9_500 })
  await page.getByRole('tab', { name: 'Plan' }).click()
  const bar = page.getByRole('group', { name: 'Plan editing' })
  await bar.getByRole('button', { name: 'Lock editing' }).click()

  const rent = page.getByRole('button', { name: 'Rent, Monthly, $1,500.00' })
  const phone = page.getByRole('button', { name: 'Phone, Monthly, $95.00' })
  const phoneYearly = page.getByRole('button', { name: 'Phone, Yearly, $1,140.00' })
  await rent.click()
  await phone.click()
  await expect(rent).toHaveAttribute('aria-pressed', 'true')
  await expect(bar).toContainText('2 selected · $1,595.00')
  // Whatever is tapped adds, any column.
  await phoneYearly.click()
  await expect(bar).toContainText('3 selected · $2,735.00')
  // Tapping one again takes it out; ✕ clears the rest.
  await rent.click()
  await expect(bar).toContainText('2 selected · $1,235.00')
  await bar.getByRole('button', { name: 'Clear total' }).click()
  await expect(bar).not.toContainText('selected')
  await expect(page.locator('[role="cell"] button[aria-pressed="true"]')).toHaveCount(0)

  // Unlocking turns taps back into edits, and the total goes with it.
  await phone.click()
  await bar.getByRole('button', { name: 'Lock editing' }).click()
  await expect(bar).not.toContainText('selected')
  await page.getByRole('button', { name: 'Phone, Monthly, $95.00' }).click()
  await expect(page.getByRole('textbox', { name: /Phone, Monthly/ })).toBeVisible()
})

test('tapping a line’s name while locked says why, in place', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-locked-tap')
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await page.getByRole('tab', { name: 'Plan' }).click()
  await page.getByRole('group', { name: 'Plan editing' }).getByRole('button', { name: 'Lock editing' }).click()
  // The table's top at the app bar: Salary in plain view, under no pinned header.
  await page.evaluate(() =>
    window.scrollBy(
      0,
      document.querySelector('[role="table"]')!.getBoundingClientRect().top -
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-h')),
    ),
  )
  // Money cells add up while locked; a name (or a %) has nothing to add.
  const salaryName = page.getByRole('row').filter({ hasText: 'Salary' }).getByRole('rowheader')
  const scrollY = await page.evaluate(() => window.scrollY)
  const cellTop = (await salaryName.boundingBox())!.y
  await salaryName.click()
  const hint = page.getByRole('status').filter({ hasText: 'Editing is locked. Tap the lock to unlock.' })
  await expect(hint).toBeVisible()
  // On the cell, and nothing moved (a toast would push the page down).
  const hintBox = (await hint.boundingBox())!
  expect(Math.abs(hintBox.y + hintBox.height - cellTop)).toBeLessThan(20)
  expect((await salaryName.boundingBox())!.y).toBe(cellTop)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
  // Taps never stack hints; one elsewhere dismisses it.
  await salaryName.click()
  await salaryName.click()
  await expect(hint).toHaveCount(1)
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await page.getByRole('heading', { name: 'Notes' }).click()
  await expect(hint).toHaveCount(0)
})

test('the section being read pins its header under the table header', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const family = await createAdminFamily('e2e-plan-pinned-section')
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  for (const name of ['Mortgage', 'Electric', 'Water', 'Internet', 'Phone', 'Car insurance', 'Gym', 'Streaming'])
    await admin.rpc('add_plan_line', { p_section: 'bills', p_name: name, p_unit: 'month', p_amount_cents: 10_000 })
  await page.getByRole('tab', { name: 'Plan' }).click()
  await expect(page.getByRole('button', { name: 'Streaming, details' })).toBeVisible()

  const sectionRow = (section: string) =>
    page.getByRole('row').filter({ has: page.getByRole('button', { name: `Add line to ${section}` }) })
  const tableHeaderBottom = async () => {
    const box = await page.getByRole('row').filter({ hasText: 'Unplanned' }).boundingBox()
    return box!.y + box!.height
  }
  // Every section's header has a copy over it; the one pinned is the one in
  // the slot under the table header (`offset` < 0: pushed up by the next).
  const pinned = () =>
    page.evaluate(() => {
      const base = document.querySelector('[role="table"] [role="rowgroup"]')!.getBoundingClientRect().bottom
      for (const copy of document.querySelectorAll<HTMLElement>('[data-pinned-section]')) {
        const box = copy.getBoundingClientRect()
        if (box.top <= base + 0.5 && box.bottom > base + 0.5)
          return { section: copy.dataset.pinnedSection!, offset: Math.round(box.top - base), height: box.height }
      }
      return null
    })
  const pinnedSection = async () => (await pinned())?.section ?? null
  // Wait until nothing on the page is still moving (data loading, a toast).
  const settle = () =>
    expect
      .poll(async () => {
        const a = await page.evaluate(() => [document.body.scrollHeight, document.querySelector('[data-plan-body]')!.getBoundingClientRect().top])
        await page.waitForTimeout(150)
        const b = await page.evaluate(() => [document.body.scrollHeight, document.querySelector('[data-plan-body]')!.getBoundingClientRect().top])
        return a.join() === b.join()
      })
      .toBe(true)
  // Scroll until a section's header sits `gap` px below the table header (the
  // header moves with the page until it pins, so in a few steps).
  const scrollHeaderTo = async (section: string, gap: number) => {
    await settle()
    for (let i = 0; i < 8; i += 1) {
      const off = (await sectionRow(section).boundingBox())!.y - (await tableHeaderBottom()) - gap
      if (Math.abs(off) < 1) return
      await page.evaluate((by) => window.scrollBy(0, by), off)
    }
    throw new Error(`could not scroll ${section} into place`)
  }
  const medicareTop = async () => (await page.getByRole('button', { name: 'Medicare, details' }).boundingBox())!.y
  await expect.poll(pinnedSection).toBeNull()

  // Withheld's header 5px short of the table header: it has pushed Income's
  // pinned header all but 5px out of the way.
  await scrollHeaderTo('Withheld', 5)
  const income = (await pinned())!
  expect(income.section).toBe('income')
  expect(income.offset).toBe(Math.round(5 - income.height))
  const before = await medicareTop()

  // 10px on, Withheld pins, covering the rows instead of pushing them.
  await settle()
  await page.evaluate(() => window.scrollBy(0, 10))
  await expect.poll(pinnedSection).toBe('withheld')
  expect(await medicareTop()).toBeCloseTo(before - 10, 0)

  // The copy works by touch but isn't announced twice.
  await expect(page.getByRole('button', { name: 'Add line to Withheld' })).toHaveCount(1)
  await page.locator('[data-pinned-section="withheld"]').getByRole('button', { name: 'Add line to Withheld', includeHidden: true }).click()
  await expect(page.getByRole('dialog', { name: 'Add withholding' })).toBeVisible()
  await page.getByRole('dialog', { name: 'Add withholding' }).getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0) // its scroll lock is released

  // Bills' header arriving pushes Withheld up px for px, then takes over.
  const pinnedHeight = (await pinned())!.height
  await scrollHeaderTo('Bills', pinnedHeight - 20)
  expect(await pinned()).toMatchObject({ section: 'withheld', offset: -20 })
  await scrollHeaderTo('Bills', -60)
  expect(await pinnedSection()).toBe('bills')

  // The handoff, checked in the very frame each scroll paints (a check that
  // waits sees a later frame, where a one-frame glitch is already gone): the
  // pinned header is the section the real headers say, never over the next
  // one, and never missing.
  const base = await tableHeaderBottom()
  const frameAfterScroll = (by: number) =>
    page.evaluate(
      ({ by, base }) =>
        new Promise<string | null>((resolve) => {
          addEventListener(
            'scroll',
            () =>
              requestAnimationFrame(() => {
                const realTop = (label: string) =>
                  [...document.querySelectorAll(`[data-plan-body] button[aria-label="Add line to ${label}"]`)][0]
                    .closest('[role=row]')!
                    .getBoundingClientRect().top
                const copy = (section: string) =>
                  document.querySelector(`[data-pinned-section="${section}"]`)!.getBoundingClientRect()
                const billsTop = realTop('Bills')
                const withheld = copy('withheld')
                const bills = copy('bills')
                if (billsTop < base - 0.5 && Math.abs(bills.top - base) > 0.5)
                  return resolve(`bills at ${billsTop}, its copy at ${bills.top}`)
                if (withheld.bottom > billsTop + 0.5) return resolve(`withheld over bills: ${withheld.bottom} > ${billsTop}`)
                resolve(null)
              }),
            { once: true },
          )
          scrollBy(0, by)
        }),
      { by, base },
    )
  await scrollHeaderTo('Bills', 4)
  for (const by of [2, 2, 2, 2, 2, 2, -2, -2, -2, -2, -2, -2, 7, -7, 7]) expect(await frameAfterScroll(by)).toBeNull()

  // Sideways, the pinned copy keeps in step with the table.
  await page.locator('[data-plan-body]').evaluate((body) => (body.scrollLeft = 120))
  await expect
    .poll(() => page.locator('[data-pinned-section="bills"]').evaluate((row) => row.parentElement!.parentElement!.scrollLeft))
    .toBeCloseTo(120, 0)

  // Back at the top, nothing.
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(pinnedSection).toBeNull()
})

test('undo and redo step through typed numbers, and never undo someone else’s change', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-undo')
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  const { data: groceries } = await admin.rpc('add_plan_line', {
    p_section: 'bills', p_name: 'Groceries', p_unit: 'month', p_amount_cents: 80_000,
  })
  await page.getByRole('tab', { name: 'Plan' }).click()

  const bar = page.getByRole('group', { name: 'Plan editing' })
  const undo = bar.getByRole('button', { name: 'Undo' })
  const redo = bar.getByRole('button', { name: 'Redo' })
  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()
  const stored = async () => {
    const { data } = await serviceClient().from('plan_lines').select('unit, amount_cents, percent_bp').eq('id', groceries as string).single()
    return data
  }
  const type = async (cell: RegExp, column: string, text: string) => {
    await page.getByRole('button', { name: cell }).click()
    const input = page.getByRole('textbox', { name: `Groceries, ${column}` })
    await input.fill(text)
    await input.press('Enter')
    await expect(input).toBeHidden()
  }

  // Two tweaks, one of them switching the line to a yearly input.
  await type(/^Groceries, Monthly,/, 'Monthly', '850')
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $850.00' })).toBeVisible()
  // The pill steps aside while a cell is open.
  await page.getByRole('button', { name: /^Groceries, Yearly,/ }).click()
  await expect(bar).toBeHidden()
  await page.getByRole('textbox', { name: 'Groceries, Yearly' }).press('Escape')
  await type(/^Groceries, Yearly,/, 'Yearly', '12000')
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $1,000.00' })).toBeVisible()

  await undo.click()
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $850.00' })).toBeVisible()
  await expect.poll(stored).toMatchObject({ unit: 'month', amount_cents: 85_000 })
  await undo.click()
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $800.00' })).toBeVisible()
  await expect.poll(stored).toMatchObject({ unit: 'month', amount_cents: 80_000 })
  await expect(undo).toBeDisabled()

  await redo.click()
  await redo.click()
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $1,000.00' })).toBeVisible()
  await expect.poll(stored).toMatchObject({ unit: 'year', amount_cents: 1_200_000 })
  await expect(redo).toBeDisabled()

  // The other person changes the line: there's nothing of ours left to undo,
  // so Undo turns off rather than overwrite their number.
  await admin.rpc('set_plan_line_amount', { p_line_id: groceries as string, p_unit: 'month', p_amount_cents: 90_000 })
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $900.00' })).toBeVisible()
  await expect(undo).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $900.00' })).toBeVisible()
  expect(await stored()).toMatchObject({ unit: 'month', amount_cents: 90_000 })

  // Like a Google Sheet: moving around the app keeps the history; a reload starts fresh.
  await type(/^Groceries, Monthly,/, 'Monthly', '950')
  const nav = page.getByRole('navigation')
  await nav.getByRole('link', { name: 'History' }).click()
  await expect(page).toHaveURL(/history/)
  await nav.getByRole('link', { name: 'Buckets' }).click()
  await page.getByRole('tab', { name: 'Plan' }).click()
  await expect(undo).toBeEnabled()
  await page.reload()
  await page.getByRole('tab', { name: 'Plan' }).click()
  await expect(page.getByRole('button', { name: 'Groceries, Monthly, $950.00' })).toBeVisible()
  await expect(undo).toBeDisabled()
})

test('undo shows what it changed, and quick taps land in order', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-undo-reveal')
  await page.setViewportSize({ width: 390, height: 760 })
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  for (let i = 1; i <= 24; i++) {
    await admin.rpc('add_plan_line', { p_section: 'bills', p_name: `Bill ${i}`, p_unit: 'month', p_amount_cents: 1_000 * i })
  }
  const { data: last } = await admin.rpc('add_plan_line', {
    p_section: 'bills', p_name: 'Last bill', p_unit: 'month', p_amount_cents: 10_000,
  })
  await page.getByRole('tab', { name: 'Plan' }).click()

  // Three quick tweaks to the last line, made at the bottom of the page.
  for (const text of ['110', '120', '130']) {
    await page.getByRole('button', { name: /^Last bill, Monthly,/ }).click()
    const input = page.getByRole('textbox', { name: 'Last bill, Monthly' })
    await input.fill(text)
    await input.press('Enter')
    await expect(input).toBeHidden()
  }
  await expect(page.getByRole('button', { name: 'Last bill, Monthly, $130.00' })).toBeVisible()

  // Back at the top, undo brings the line into view and it glows.
  const row = page.getByRole('row').filter({ hasText: 'Last bill' })
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(row).not.toBeInViewport({ timeout: 500 })
  }).toPass()
  const undo = page.getByRole('group', { name: 'Plan editing' }).getByRole('button', { name: 'Undo' })
  await undo.click()
  await expect(row).toBeInViewport()
  await expect(row.locator('.plan-row-flash')).toHaveCount(1)
  await expect(page.getByText('Undid Last bill')).toBeAttached()
  // Focus stays on Undo, even once there's nothing left to undo.
  await expect(undo).toBeFocused()

  // Two more taps at once: saves land in order, ending where it started.
  await undo.click()
  await undo.click()
  await expect(undo).toBeDisabled()
  await expect(undo).toBeFocused()
  await expect(page.getByRole('button', { name: 'Last bill, Monthly, $100.00' })).toBeVisible()
  await expect
    .poll(async () => {
      const { data } = await serviceClient().from('plan_lines').select('amount_cents').eq('id', last as string).single()
      return Number(data?.amount_cents)
    })
    .toBe(10_000)
  await page.waitForTimeout(1000) // no late reload puts an older value back
  await expect(page.getByRole('button', { name: 'Last bill, Monthly, $100.00' })).toBeVisible()
})

test('the edit pill rests under the table, and scrolls away under the app header', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-pill-rest')
  await page.setViewportSize({ width: 390, height: 760 })
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await admin.rpc('set_plan_notes', { p_notes: Array(30).fill('A long household note.').join('\n') })
  await page.getByRole('tab', { name: 'Plan' }).click()
  const pill = page.getByRole('group', { name: 'Plan editing' })
  await expect(pill).toBeVisible()
  // The tab's slide-in (a transform) would hide a stacking bug while it plays.
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()))

  const layout = () =>
    page.evaluate(() => {
      const p = document.querySelector('[aria-label="Plan editing"]')!.getBoundingClientRect()
      const t = document.querySelector('[role="table"]')!.getBoundingClientRect()
      const n = document.querySelector('section[aria-label="Notes"]')!.getBoundingClientRect()
      const h = document.querySelector('header')!.getBoundingClientRect()
      return { pillTop: p.top, pillBottom: p.bottom, pillMid: p.top + p.height / 2, pillX: p.left + p.width / 2, tableBottom: t.bottom, notesTop: n.top, headerBottom: h.bottom }
    })

  // While the table runs past the screen, the pill floats over it.
  let at = await layout()
  expect(at.tableBottom).toBeGreaterThan(at.pillBottom)

  // At the table's end it rests in its spot: after the table, before the notes.
  await page.evaluate(() => window.scrollBy(0, document.querySelector('[role="table"]')!.getBoundingClientRect().bottom - 300))
  at = await layout()
  expect(at.pillTop).toBeGreaterThan(at.tableBottom)
  expect(at.pillBottom).toBeLessThan(at.notesTop)

  // Scrolled up under the app header, the header stays on top.
  await page.evaluate(() => {
    const p = document.querySelector('[aria-label="Plan editing"]')!.getBoundingClientRect()
    const h = document.querySelector('header')!.getBoundingClientRect()
    window.scrollBy(0, p.top + p.height / 2 - h.bottom / 2)
  })
  at = await layout()
  expect(at.pillMid).toBeLessThan(at.headerBottom)
  const onTop = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('header') !== null, { x: at.pillX, y: at.pillMid })
  expect(onTop).toBe(true)
})

test('Largest first lists every line going out together, on screen only, and holds still while a cell is open', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-sort')
  const vacation = await insertBucket(serviceClient(), family.familyId, 'Vacation fund', null)
  await signIn(page, family.adminEmail, family.adminPassword)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await admin.rpc('add_plan_line', { p_section: 'withheld', p_name: 'Taxes', p_unit: 'month', p_amount_cents: 150_000 })
  await admin.rpc('add_plan_line', { p_section: 'bills', p_name: 'Phone', p_unit: 'month', p_amount_cents: 8_000 })
  await admin.rpc('add_plan_line', { p_section: 'bills', p_name: 'Mortgage', p_unit: 'month', p_amount_cents: 200_000 })
  await admin.rpc('add_plan_line', { p_section: 'bills', p_name: 'Groceries', p_unit: 'week', p_amount_cents: 20_000 })
  await admin.rpc('add_plan_line', { p_section: 'buckets', p_unit: 'month', p_amount_cents: 50_000, p_bucket_id: vacation })
  const names = ['Salary', 'Taxes', 'Phone', 'Mortgage', 'Groceries', 'Vacation fund']
  const shown = () =>
    page
      .getByRole('button', { name: /, details$/ })
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!.replace(', details', '')))
      .then((all) => all.filter((n) => names.includes(n)))
  const saved = async () => {
    const { data } = await serviceClient()
      .from('plan_lines')
      .select('name')
      .eq('family_id', family.familyId)
      .eq('section', 'bills')
      .order('sort_order')
    return (data ?? []).map((l) => l.name)
  }
  const headers = () =>
    page
      .getByRole('button', { name: /^Add line to / })
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!.replace('Add line to ', '')))
  const takeHome = page.getByRole('rowheader', { name: 'Take-home', exact: true })

  await page.getByRole('tab', { name: 'Plan' }).click()
  await expect.poll(shown).toEqual(['Salary', 'Taxes', 'Phone', 'Mortgage', 'Groceries', 'Vacation fund'])
  expect(await headers()).toEqual(['Income', 'Withheld', 'Bills', 'Buckets'])
  await expect(takeHome).toBeVisible()

  await page.getByRole('button', { name: 'View', exact: true }).click()
  const view = page.getByRole('dialog', { name: 'View' })
  await view.getByRole('switch', { name: 'Largest first' }).click()
  await view.getByRole('button', { name: 'Close' }).click()
  // Income keeps its place; everything going out is one list, biggest first:
  // Mortgage $24,000 a year, Taxes $18,000, Groceries $10,400, Vacation fund $6,000, Phone $960.
  await expect.poll(shown).toEqual(['Salary', 'Mortgage', 'Taxes', 'Groceries', 'Vacation fund', 'Phone'])
  expect(await headers()).toEqual(['Income'])
  await expect(takeHome).toHaveCount(0)
  // The order is set, so nothing can be dragged or moved by hand.
  await expect(page.getByRole('table').locator('[data-reorder-grip]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Phone, details' }).click()
  const sheet = page.getByRole('dialog', { name: 'Edit line' })
  await expect(sheet.getByRole('button', { name: 'Move up' })).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Close' }).click()

  // A new number holds its row in place while a cell is open (here the next
  // one tapped), then the row moves to its place.
  await page.getByRole('button', { name: /^Phone, Monthly/ }).click()
  await page.getByRole('textbox', { name: 'Phone, Monthly' }).fill('5000')
  await page.getByRole('button', { name: /^Groceries, Monthly/ }).click()
  await expect(page.getByRole('textbox', { name: 'Groceries, Monthly' })).toBeFocused()
  await page.waitForTimeout(800)
  expect(await shown()).toEqual(['Salary', 'Mortgage', 'Taxes', 'Groceries', 'Vacation fund', 'Phone'])
  await page.keyboard.press('Escape')
  await expect.poll(shown).toEqual(['Salary', 'Phone', 'Mortgage', 'Taxes', 'Groceries', 'Vacation fund'])

  // Undo moves it straight back.
  await page.getByRole('group', { name: 'Plan editing' }).getByRole('button', { name: 'Undo' }).click()
  await expect.poll(shown).toEqual(['Salary', 'Mortgage', 'Taxes', 'Groceries', 'Vacation fund', 'Phone'])

  // Only the view changed; it's kept on this device.
  expect(await saved()).toEqual(['Phone', 'Mortgage', 'Groceries'])
  await page.reload()
  await expect.poll(shown).toEqual(['Salary', 'Mortgage', 'Taxes', 'Groceries', 'Vacation fund', 'Phone'])
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await view.getByRole('switch', { name: 'Largest first' }).click()
  await view.getByRole('button', { name: 'Close' }).click()
  await expect.poll(shown).toEqual(['Salary', 'Taxes', 'Phone', 'Mortgage', 'Groceries', 'Vacation fund'])
  expect(await headers()).toEqual(['Income', 'Withheld', 'Bills', 'Buckets'])
  await expect(takeHome).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Phone' }).locator('[data-reorder-grip] svg')).toHaveCount(1)
})

/** Admin with a plan: $120,000/yr salary, $2,000/mo rent, Groceries at $800/mo. */
async function draftHousehold(slug: string) {
  const family = await createAdminFamily(slug)
  const svc = serviceClient()
  const groceries = await insertBucket(svc, family.familyId, 'Groceries', null)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await admin.rpc('add_plan_line', { p_section: 'bills', p_name: 'Rent', p_unit: 'month', p_amount_cents: 200_000 })
  await admin.rpc('add_plan_line', { p_section: 'buckets', p_unit: 'month', p_amount_cents: 80_000, p_bucket_id: groceries })
  const planAmount = async (name: string) => {
    const { data } = await svc.from('plan_lines').select('amount_cents').eq('family_id', family.familyId).eq('name', name).single()
    return data?.amount_cents
  }
  return { family, svc, planAmount }
}

async function typeCell(page: Page, line: string, column: string, value: string) {
  await page.getByRole('button', { name: new RegExp(`^${line}, ${column},`) }).click()
  const input = page.getByRole('textbox', { name: `${line}, ${column}` })
  await input.fill(value)
  await input.press('Enter')
  await expect(input).toBeHidden()
}

test('a draft holds changes until applied: both numbers in each cell, a count, a review, one apply', async ({ page }) => {
  const { family, planAmount } = await draftHousehold('e2e-plan-draft')
  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  await signIn(page, family.adminEmail, family.adminPassword)
  await page.getByRole('tab', { name: 'Plan' }).click()

  const bar = page.getByRole('group', { name: 'Plan editing' })
  await bar.getByRole('button', { name: 'Start a draft' }).click()
  await expect(bar.getByRole('button', { name: 'Review the draft, no changes' })).toContainText('Draft · No changes')

  await typeCell(page, 'Rent', 'Monthly', '2100')
  await typeCell(page, 'Groceries', 'Monthly', '700')
  // The draft's number, with the plan's under it; totals too.
  await expect(page.getByRole('button', { name: 'Rent, Monthly, $2,100.00, was $2,000.00' })).toBeVisible()
  // +$100 rent and −$100 groceries: Unplanned doesn't move, so it shows one number.
  const unplanned = page.getByRole('row').filter({ hasText: 'Unplanned' })
  await expect(unplanned).toContainText('$7,200.00')
  await expect(unplanned).not.toContainText('was')
  await expect(bar.getByRole('button', { name: 'Review the draft, 2 changes' })).toContainText('Draft · 2 changes')
  // Nothing reached the plan.
  expect(await planAmount('Rent')).toBe(200_000)

  // Typing a line back to the plan's number takes it out of the draft.
  await typeCell(page, 'Groceries', 'Yearly', '9600')
  await expect(bar.getByRole('button', { name: 'Review the draft, 1 change' })).toBeVisible()
  await typeCell(page, 'Groceries', 'Monthly', '700')

  await bar.getByRole('button', { name: /^Review the draft/ }).click()
  const review = page.getByRole('dialog', { name: 'Draft', exact: true })
  const unplannedRow = review.getByRole('row', { name: /^Unplanned / })
  // $10,000 − $2,000 − $800 = $7,200 now; the draft moves $100 out and $100 back.
  await expect(unplannedRow).toContainText('$7,200.00')
  await expect(unplannedRow).toContainText('$0.00')
  await expect(review.getByRole('row', { name: /^Rent / })).toContainText('+$100.00')
  await expect(review.getByRole('row', { name: /^Groceries / })).toContainText('\u2212\u2060$100.00')
  await review.getByRole('button', { name: 'Yearly' }).click()
  await expect(review.getByRole('row', { name: /^Rent / })).toContainText('$25,200.00')

  await review.getByRole('button', { name: 'Apply changes' }).click()
  await expect(review).toBeHidden()
  await expect(page.getByText('Plan updated')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rent, Monthly, $2,100.00' })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Start a draft' })).toBeVisible()
  expect(await planAmount('Rent')).toBe(210_000)
  expect(pageErrors).toEqual([])
})

test('a shared member changes the plan through a draft; discard confirms only when it loses changes', async ({ page }) => {
  const { family, planAmount } = await draftHousehold('e2e-plan-draft-shared')
  const member = await addMember(family.familyId, 'member', 'Partner')
  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  await signIn(page, member.email, member.password)
  await page.getByRole('tab', { name: 'Plan' }).click()

  // Outside a draft the plan reads only; the pill offers a draft and no lock.
  const bar = page.getByRole('group', { name: 'Plan editing' })
  await expect(bar.getByRole('button', { name: 'Lock editing' })).toHaveCount(0)
  await bar.getByRole('button', { name: 'Start a draft' }).click()
  await expect(bar.getByRole('button', { name: 'Lock editing' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Add line to/ })).toHaveCount(0)

  // Discarding a draft with a change asks first.
  await typeCell(page, 'Rent', 'Monthly', '1900')
  await bar.getByRole('button', { name: 'Review the draft, 1 change' }).click()
  const review = page.getByRole('dialog', { name: 'Draft', exact: true })
  await review.getByRole('button', { name: 'Discard' }).click()
  const confirm = page.getByRole('dialog', { name: 'Discard the draft?' })
  await expect(confirm).toContainText('Its 1 change is lost.')
  await confirm.getByRole('button', { name: 'Discard' }).click()
  await expect(review).toBeHidden()
  await expect(page.getByRole('button', { name: 'Rent, Monthly, $2,000.00' })).toBeVisible()

  // An empty draft ends on one tap.
  await bar.getByRole('button', { name: 'Start a draft' }).click()
  await bar.getByRole('button', { name: 'Review the draft, no changes' }).click()
  await expect(review).toContainText('No changes yet.')
  await expect(review.getByRole('button', { name: 'Apply changes' })).toHaveCount(0)
  await review.getByRole('button', { name: 'Discard' }).click()
  await expect(review).toBeHidden()
  await expect(page.getByRole('dialog', { name: 'Discard the draft?' })).toHaveCount(0)

  // And she can apply one.
  await bar.getByRole('button', { name: 'Start a draft' }).click()
  await typeCell(page, 'Rent', 'Monthly', '1950')
  await bar.getByRole('button', { name: 'Review the draft, 1 change' }).click()
  await review.getByRole('button', { name: 'Apply changes' }).click()
  await expect(review).toBeHidden()
  await expect(page.getByRole('button', { name: 'Rent, Monthly, $1,950.00' })).toBeVisible()
  expect(await planAmount('Rent')).toBe(195_000)
  expect(pageErrors).toEqual([])
})

test('a cell opened in a draft never writes to the plan, even once the other phone ends the draft', async ({ page }) => {
  const { family, svc, planAmount } = await draftHousehold('e2e-plan-draft-race')
  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  await signIn(page, family.adminEmail, family.adminPassword)
  await page.getByRole('tab', { name: 'Plan' }).click()
  const bar = page.getByRole('group', { name: 'Plan editing' })
  await bar.getByRole('button', { name: 'Start a draft' }).click()
  await expect(bar.getByRole('button', { name: 'Review the draft, no changes' })).toBeVisible()

  await page.getByRole('button', { name: /^Rent, Monthly,/ }).click()
  const input = page.getByRole('textbox', { name: 'Rent, Monthly' })
  await input.fill('2300')
  // The other phone discards the draft while the cell is open.
  const otherPhone = await userClient(family.adminEmail, family.adminPassword)
  expect((await otherPhone.rpc('discard_plan_draft')).error).toBeNull()
  // The pill hides while a cell is open; the table's sky ring going says the draft ended.
  await expect(page.getByRole('table', { name: 'Plan' })).not.toHaveClass(/ring-sky/)
  await expect(input).toHaveValue('2300')
  await input.press('Enter')

  // The number starts a new draft; the plan (and its rule) stay put.
  await expect(bar.getByRole('button', { name: 'Review the draft, 1 change' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rent, Monthly, $2,300.00, was $2,000.00' })).toBeVisible()
  expect(await planAmount('Rent')).toBe(200_000)
  const { data: rows } = await svc.from('plan_draft_lines').select('amount_cents').eq('family_id', family.familyId)
  expect(rows).toEqual([{ amount_cents: 230_000 }])
  expect(pageErrors).toEqual([])
})

test('a Buckets line shows what’s in its bucket under its name, live', async ({ page }) => {
  const family = await createAdminFamily('e2e-plan-balance')
  const svc = serviceClient()
  const groceries = await insertBucket(svc, family.familyId, 'Groceries', null, 412.5)
  const admin = await userClient(family.adminEmail, family.adminPassword)
  await admin.rpc('add_plan_line', { p_section: 'income', p_name: 'Salary', p_unit: 'year', p_amount_cents: 12_000_000 })
  await admin.rpc('add_plan_line', { p_section: 'bills', p_name: 'Rent', p_unit: 'month', p_amount_cents: 200_000 })
  await admin.rpc('add_plan_line', { p_section: 'buckets', p_unit: 'month', p_amount_cents: 80_000, p_bucket_id: groceries })

  await signIn(page, family.adminEmail, family.adminPassword)
  await page.getByRole('tab', { name: 'Plan' }).click()
  const groceriesName = page.getByRole('rowheader').filter({ hasText: 'Groceries' })
  await expect(groceriesName).toContainText('$412.50')
  await expect(groceriesName.getByRole('img', { name: 'In the bucket' })).toBeVisible()
  // Only Buckets lines have a bucket.
  await expect(page.getByRole('rowheader').filter({ hasText: 'Rent' }).getByRole('img', { name: 'In the bucket' })).toHaveCount(0)

  // Money moving shows here without a reload.
  expect((await svc.from('buckets').update({ allocated_amount: 380 }).eq('id', groceries)).error).toBeNull()
  await expect(groceriesName).toContainText('$380')
})
