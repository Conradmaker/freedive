import { strict as assert } from 'node:assert'
import { app, BrowserWindow, session, type Session, type WebContents } from 'electron'
import { createBrowser, isBrowserSession, type BrowserApproval } from '../main/browser/browser'
import { guardWebContents } from '../main/app/window-guard'
import type { BrowserStep } from '../main/browser/commands'

/**
 * `freedive --cli browser-smoke`: the separate browser window in real Chromium against a synthetic page that an
 * https handler serves from memory (Opensky `scripts/browser-smoke.js`, MIT). It never reaches a site, the desktop
 * input driver or a model. Prints one line per group of checks; exits non-zero on the first failure.
 */
const PAGE = `<!doctype html><title>Untrusted page title</title>
<button id="go">Next</button><button>Same</button><button>Same</button>
<button disabled>Blocked</button><button hidden>Hidden</button>
<button onclick="window.open('https://other.invalid')">New tab</button>
<a href="https://other.invalid/">Other site</a>
<label>Query <input id="field" type="search"></label>
<textarea aria-label="Details"></textarea>
<input type="password" aria-label="Locked">
<button id="away" onclick="location.href='/next'">Continue</button>
<script>
 window.clicks=0;
 window.inputs=0;
 document.addEventListener("click",()=>window.clicks++);
 document.addEventListener("input",()=>window.inputs++);
</script>`
const ORIGIN = 'https://sample.invalid'

type Approve = (proposal: BrowserApproval) => boolean | Promise<boolean>

async function rejects(promise: Promise<unknown>, code: string): Promise<void> {
  try {
    await promise
  } catch (error) {
    assert.equal((error as { code?: string }).code, code)
    return
  }
  assert.fail(`expected "${code}"`)
}

// The load event can come before the first frame: wait for the page's own paint.
function waitForPaint(wc: WebContents): Promise<unknown> {
  return wc.executeJavaScript(`new Promise((resolve, reject) => {
    const observer = new PerformanceObserver((list) => {
      if (!list.getEntriesByName("first-contentful-paint").length) return;
      clearTimeout(timer); observer.disconnect(); resolve();
    });
    const timer = setTimeout(() => { observer.disconnect(); reject(Error("did not paint")) }, 5000);
    observer.observe({ type: "paint", buffered: true });
  })`)
}

export async function runBrowserSmoke(log: (line: string) => void): Promise<number> {
  // Closing the test window must not end the command (Electron quits when its last window closes).
  app.on('window-all-closed', () => undefined)
  // The app's own window guard, as the app installs it: the browser window must never reach the user's browser.
  const handedOut: string[] = []
  app.on('web-contents-created', (_event, contents) => {
    if (isBrowserSession(contents.session)) return
    guardWebContents(contents, async (url) => {
      handedOut.push(url)
    })
  })
  let isolated: Session | undefined
  const browser = createBrowser({
    BrowserWindow,
    session: {
      fromPartition(partition, options) {
        isolated = session.fromPartition(partition, options)
        isolated.protocol.handle('https', (request) => {
          if (new URL(request.url).origin !== ORIGIN) return new Response(null, { status: 403 })
          return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } })
        })
        return isolated
      }
    }
  })
  const click = (name: string): BrowserStep => ({ action: 'click', name })
  const type = (name: string, text: string): BrowserStep => ({ action: 'type', name, text })
  const select = (name: string, text: string): BrowserStep => ({ action: 'select', name, text })
  const run = (step: BrowserStep, approve: Approve, options: { signal?: AbortSignal } = {}): Promise<true> =>
    browser.perform(step, { check: () => undefined, approve: async (p) => approve(p), ...options })
  const timer = setTimeout(() => {
    log('browser-smoke: timed out')
    process.exit(1)
  }, 60_000)
  try {
    await browser.open(ORIGIN)
    assert.equal(browser.isOpen(), true)
    await rejects(browser.open(ORIGIN), 'open')
    const win = BrowserWindow.getAllWindows().find((w) => w.getTitle() === ORIGIN)!
    const wc = win.webContents
    const page = (src: string): Promise<unknown> => wc.executeJavaScript(src)
    await waitForPaint(wc)
    assert.equal(win.getTitle(), ORIGIN)
    assert.notEqual(isolated, session.defaultSession)
    assert.equal(isolated!.isPersistent(), false)
    assert.equal(await page("typeof require + ':' + typeof process"), 'undefined:undefined')
    assert.equal(await page('Notification.permission'), 'denied')
    let calls = 0
    const approve: Approve = ({ frame, origin, role, x, y }) => {
      calls++
      assert.equal(origin, ORIGIN)
      if (role === 'field') assert.equal(frame, undefined)
      else {
        assert.match(frame ?? '', /^data:image\/png;base64,/)
        assert.ok(x !== undefined && y !== undefined && x > 0 && x < 1000 && y > 0 && y < 1000)
      }
      return true
    }
    for (const step of [click('Missing'), click('Same'), click('Hidden'), click('Blocked'), click('Other site'), type('Locked', 'sample')]) {
      await rejects(run(step, approve), 'ambiguous')
    }
    assert.equal(calls, 0)
    log('ok  isolated site, denied permissions, ambiguous and unsafe targets never reach review')

    let refusals = 0
    await rejects(
      run(click('Next'), ({ frame }) => {
        refusals++
        assert.match(frame ?? '', /^data:image\/png;base64,/)
        return false
      }),
      'cancelled'
    )
    assert.equal(refusals, 1)
    assert.equal(await page('clicks'), 0)
    await run(click('Next'), approve)
    assert.equal(await page('clicks'), 1)
    const words = "only data \u2014 '); window.clicks++; ("
    await run(type('Query', words), approve)
    assert.deepEqual(await page('[field.value, inputs, clicks]'), [words, 1, 1])
    await run(type('Details', 'two\nlines'), approve)
    assert.deepEqual(await page("[document.querySelector('textarea').value, inputs]"), ['two\nlines', 2])
    assert.ok(!wc.debugger.isAttached())
    log('ok  one dispatch per approval, typed text stays data, a refusal sends nothing')

    for (const change of [
      'go.replaceWith(go.cloneNode(true))',
      "go.style.marginLeft='10px'",
      "go.style.color='blue'",
      "go.insertAdjacentHTML('afterend','<button id=copy>Next</button>')"
    ]) {
      await rejects(
        run(click('Next'), async () => {
          await page(change)
          return true
        }),
        'changed'
      )
    }
    await page("document.querySelector('#copy').remove()")
    await rejects(
      run(click('Next'), async () => {
        await page("go.dispatchEvent(new Event('pointerdown'))")
        return true
      }),
      'changed'
    )
    const moved = new Promise((resolve) => wc.once('did-navigate-in-page', resolve))
    await rejects(
      run(click('Next'), async () => {
        await page("history.pushState({}, '', '/changed')")
        return true
      }),
      'changed'
    )
    await moved
    await rejects(
      run(click('Next'), () => {
        browser.cancel()
        return true
      }),
      'cancelled'
    )
    const stop = new AbortController()
    let release: (yes: boolean) => void = () => undefined
    let entered: () => void = () => undefined
    const inReview = new Promise<void>((resolve) => (entered = resolve))
    const blocked = run(
      click('Next'),
      () => {
        entered()
        return new Promise<boolean>((resolve) => (release = resolve))
      },
      { signal: stop.signal }
    )
    await inReview
    await rejects(run(click('Next'), approve), 'refused')
    stop.abort()
    await rejects(blocked, 'cancelled')
    release(true)
    assert.equal(await page('clicks'), 1)
    assert.ok(!wc.debugger.isAttached())
    log('ok  replacement, movement, redraw, duplication, a touch, navigation and Stop prevent the action')

    await run(click('New tab'), approve)
    assert.equal(BrowserWindow.getAllWindows().filter((w) => w.getTitle() === ORIGIN || w.webContents.getURL().includes('other.invalid')).length, 1)
    await page("location.href='https://other.invalid/'")
    await new Promise((resolve) => setTimeout(resolve, 150))
    assert.equal(new URL(wc.getURL()).origin, ORIGIN)
    assert.deepEqual(handedOut, [])
    const loaded = new Promise<void>((resolve) => wc.once('did-finish-load', () => resolve()))
    await run(click('Continue'), approve)
    await loaded
    assert.equal(wc.getURL(), `${ORIGIN}/next`)
    await waitForPaint(wc)
    log('ok  no pop-ups, no other site, same-site navigation works')

    const allow: Approve = () => true
    const refuse = async (step: BrowserStep): Promise<void> => rejects(run(step, allow), 'ambiguous')
    await page(`
      window.targetClicks = [];
      document.addEventListener("click", (e) => targetClicks.push(e.target.id));
      const area = document.createElement("section");
      area.id = "area";
      document.body.append(area);
      setTimeout(() => {
        area.innerHTML = '<button id="late" disabled>View schedule</button>';
        requestAnimationFrame(() => { late.disabled = false; late.style.marginLeft = "18px"; });
      }, 120);
      undefined;
    `)
    await run(click('View schedule'), allow)
    assert.deepEqual(await page('targetClicks'), ['late'])
    await page(`
      area.innerHTML = '<table><tr><th scope="row">April</th><td><button id="apr">Edit</button></td></tr>' +
        '<tr><th scope="row">May</th><td><button id="may">Edit</button></td></tr></table>';
    `)
    await refuse(click('Edit'))
    await run({ action: 'click', name: 'Edit', scope: 'May' }, (proposal) => {
      assert.equal(proposal.scope, 'May')
      return true
    })
    assert.deepEqual(await page('targetClicks'), ['late', 'may'])
    log('ok  late controls settle before review, a row is named by its own header')

    await page(`
      area.innerHTML = '<fieldset><legend>Trip</legend><label>From <select id="fromCity">' +
        '<option>Berlin</option><option label="Seoul">SEL</option><option>Nice</option><option>Nice</option></select></label></fieldset>' +
        '<label>Month <select autocomplete="cc-exp-month"><option>June</option></select></label>' +
        '<label><input id="box" type="checkbox">Return trip</label>';
      window.changes = 0; window.inputs = 0;
      fromCity.addEventListener("change", () => changes++);
      undefined;
    `)
    await refuse(select('Month', 'June'))
    await refuse(select('From', 'Nice'))
    await run({ action: 'select', name: 'From', text: 'Seoul', scope: 'Trip' }, ({ text, frame }) => {
      assert.equal(text, 'Seoul')
      assert.equal(frame, undefined)
      return true
    })
    assert.deepEqual(await page('[fromCity.selectedIndex, inputs, changes]'), [1, 1, 1])
    await page('box.onclick = (event) => event.preventDefault(); undefined')
    await rejects(run(click('Return trip'), allow), 'unconfirmed')
    assert.equal(await page('box.checked'), false)
    log('ok  a menu needs one exact option, a card-like field is refused, an undone change is reported')

    await page("sessionStorage.setItem('sample','yes'); localStorage.setItem('sample','yes')")
    await rejects(
      run(click('Return trip'), () => {
        browser.close()
        return true
      }),
      'cancelled'
    )
    assert.ok(!browser.isOpen())
    await browser.open(ORIGIN)
    const fresh = BrowserWindow.getAllWindows().find((w) => w.getTitle() === ORIGIN)!
    assert.equal(await fresh.webContents.executeJavaScript("localStorage.getItem('sample') || sessionStorage.getItem('sample')"), null)
    browser.close()
    log('ok  closing cancels the action and drops the site data')
    return 0
  } catch (error) {
    log(`FAIL ${(error as { code?: string }).code ?? ""} ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
    return 1
  } finally {
    clearTimeout(timer)
    browser.close()
  }
}
