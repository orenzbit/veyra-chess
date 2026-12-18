export async function openMenuPage(page,key){
  await page.locator('.vc-toggle').click();
  const button=page.locator('[data-menu-page="'+key+'"]');
  if(!await button.isVisible())await button.locator('..').locator('summary').click();
  await button.click();
}
