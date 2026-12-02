/**
 * Lighthouse CI Puppeteer script for authenticated Sekkha routes.
 * Skips login for public routes ("/", "/login") so they are audited unauthenticated.
 * For protected routes, signs in once via /login using LHCI_EMAIL / LHCI_PASSWORD
 * (defaults to dev seed admin@sekkha.com / password123).
 */
module.exports = async function lighthouseAuth(browser, context) {
  const targetUrl = new URL(context.url)
  if (targetUrl.pathname === "/" || targetUrl.pathname === "/login") {
    return
  }

  const page = await browser.newPage()
  try {
    const loginUrl = `${targetUrl.origin}/login`
    await page.goto(loginUrl, { waitUntil: "networkidle2", timeout: 20000 })

    const alreadySignedIn = await page.evaluate(() =>
      Boolean(window.localStorage.getItem("sekkha_access_token"))
    )
    if (alreadySignedIn) return

    const email = process.env.LHCI_EMAIL || "admin@sekkha.com"
    const password = process.env.LHCI_PASSWORD || "password123"

    await page.waitForSelector('input[name="identifier"], input[type="text"], input[type="email"]', {
      timeout: 10000,
    })
    const identifierInput = await page.$(
      'input[name="identifier"], input[type="email"], input[type="text"]'
    )
    const passwordInput = await page.$('input[type="password"]')

    if (!identifierInput || !passwordInput) {
      throw new Error("Login form inputs not found for Lighthouse auth")
    }

    await identifierInput.type(email)
    await passwordInput.type(password)

    const [loginResponse] = await Promise.all([
      page
        .waitForResponse(
          (res) =>
            res.url().includes("/api/auth/") &&
            res.request().method() === "POST",
          { timeout: 10000 }
        )
        .catch(() => null),
      page.click('button[type="submit"]'),
    ])

    if (!loginResponse) {
      throw new Error(
        "No /api/auth/* POST response after submit. Ensure sekkha-api is running (port 4000) and the login form submitted."
      )
    }

    if (loginResponse.status() >= 500) {
      throw new Error(
        `Backend API returned HTTP ${loginResponse.status()} during Lighthouse auth. Start sekkha-api (port 4000) before running perf:lighthouse.`
      )
    }

    if (!loginResponse.ok()) {
      throw new Error(
        `Lighthouse auth failed with HTTP ${loginResponse.status()}. Check LHCI_EMAIL / LHCI_PASSWORD (default: admin@sekkha.com / password123).`
      )
    }

    await page.waitForFunction(
      () => Boolean(window.localStorage.getItem("sekkha_access_token")),
      { timeout: 10000 }
    )
  } finally {
    await page.close()
  }
}
