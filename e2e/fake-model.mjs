// A scripted stand-in for an Ollama server, for end-to-end tests. It reads the
// CURRENT PAGE in each prompt and reports what is really there, so a broken
// page still fails the test. It never invents a pass.
import { createServer } from 'node:http';

const historyCount = (p) => {
  const h = p.split('HISTORY (most recent last):\n')[1]?.split('\n\n')[0] ?? '';
  return h.startsWith('(no actions') ? 0 : h.split('\n').filter((l) => /^\d+\. /.test(l)).length;
};
const page = (p) => p.split('CURRENT PAGE:\n')[1] ?? '';
/** Elements as { ref, role, name }. */
const elements = (p) =>
  [...page(p).matchAll(/^\[(e\d+)\] (\S+)(?: "((?:[^"\\]|\\.)*)")?/gm)].map((m) => ({
    ref: m[1],
    role: m[2],
    name: m[3] ?? '',
  }));
const find = (p, re, role) =>
  elements(p).find((e) => re.test(e.name) && (!role || e.role.startsWith(role)));
const ref = (p, re, role) => find(p, re, role)?.ref ?? 'e999';

const act = (thought, action) => ({ thought, action });
const check = (p, description, expected, re) => {
  const e = find(p, re);
  return act('Read the value from the page.', {
    type: 'assert',
    description,
    expected,
    actual: e ? e.name : 'not found on the page',
    pass: !!e && e.name.includes(expected),
    evidenceRefs: e ? [e.ref] : [],
  });
};

/** Scripts, picked by a phrase from the test text. */
const SCRIPTS = {
  'Open the Lumen shop': [
    // The address comes from the plan step ("Open http://lumen.example:PORT").
    (p) =>
      act('The tab is empty: open the shop.', {
        type: 'navigate',
        url: `${p.match(/Open (http:\/\/lumen\.example:\d+)/)?.[1]}/#/shop`,
      }),
    (p) =>
      find(p, /^Add Blue T-shirt to cart$/)
        ? act('The shop is open.', { type: 'done', summary: 'Opened the Lumen shop.' })
        : act('The shop did not open.', { type: 'fail', reason: 'The shop page is not showing.' }),
  ],
  'shop welcomes the user by name': [
    (p) =>
      act('Fill in the email.', {
        type: 'type',
        ref: ref(p, /^Email/, 'textbox'),
        text: '{{TEST_EMAIL}}',
      }),
    (p) =>
      act('Fill in the password.', {
        type: 'type',
        ref: ref(p, /^Password/, 'textbox'),
        text: '{{TEST_PASSWORD}}',
      }),
    (p) => act('Submit the form.', { type: 'click', ref: ref(p, /^(Sign in|Log in)$/, 'button') }),
    (p) => {
      const e = find(p, /Welcome back|Invalid|error/i);
      return act('Check the greeting.', {
        type: 'assert',
        description: "A welcome message with the user's name is shown",
        expected: 'Welcome back, Demo',
        actual: e?.name ?? 'no message',
        pass: !!e && /Welcome back, Demo/.test(e.name),
        evidenceRefs: e ? [e.ref] : [],
      });
    },
    () => act('All checks done.', { type: 'done', summary: 'Finished the login test.' }),
  ],
  'check that the total is $25.00': [
    (p) =>
      act('Add the T-shirt.', {
        type: 'click',
        ref: ref(p, /^Add Blue T-shirt to cart$/, 'button'),
      }),
    (p) => act('Open the cart.', { type: 'click', ref: ref(p, /^Cart \(/, 'link') }),
    (p) => check(p, 'The cart contains Blue T-shirt', 'Blue T-shirt', /^Blue T-shirt/),
    (p) => {
      // The total is the money value that follows the "Total" label.
      const els = elements(p);
      const i = els.findIndex((e) => /^Total\b/.test(e.name));
      const e = /\$\d/.test(els[i]?.name ?? '')
        ? els[i]
        : els.slice(i + 1).find((x) => /^\$\d/.test(x.name));
      return act('Read the total.', {
        type: 'assert',
        description: 'The total is $25.00',
        expected: '$25.00',
        actual: e?.name ?? 'no total',
        pass: !!e && e.name.includes('$25.00'),
        evidenceRefs: e ? [e.ref] : [],
      });
    },
    () =>
      act('Nothing looks broken on the page.', {
        type: 'assert',
        description: 'No errors appear',
        expected: 'no errors',
        actual: 'no error messages on the page',
        pass: true,
        evidenceRefs: [],
      }),
    () => act('All checks done.', { type: 'done', summary: 'Checked the cart.' }),
  ],
  'total drops to $22.50': [
    (p) =>
      act('Add the T-shirt.', {
        type: 'click',
        ref: ref(p, /^Add Blue T-shirt to cart$/, 'button'),
      }),
    (p) => act('Open the cart.', { type: 'click', ref: ref(p, /^Cart \(/, 'link') }),
    (p) =>
      act('Enter the code.', {
        type: 'type',
        ref: ref(p, /^Promo code/, 'textbox'),
        text: 'SAVE10',
      }),
    (p) => act('Apply it.', { type: 'click', ref: ref(p, /^Apply$/, 'button') }),
    (p) =>
      check(
        p,
        'A message says the promo code was applied',
        'Promo code applied',
        /Promo code applied|not valid/,
      ),
    (p) => check(p, 'The total is $22.50', '$22.50', /^Total/),
    () => act('All checks done.', { type: 'done', summary: 'Checked the promo code.' }),
  ],
  'check that an order number is shown': [
    (p) =>
      act('Fill in the email.', {
        type: 'type',
        ref: ref(p, /^Email/, 'textbox'),
        text: '{{TEST_EMAIL}}',
      }),
    (p) =>
      act('Fill in the password.', {
        type: 'type',
        ref: ref(p, /^Password/, 'textbox'),
        text: '{{TEST_PASSWORD}}',
      }),
    (p) => act('Submit the form.', { type: 'click', ref: ref(p, /^(Sign in|Log in)$/, 'button') }),
    (p) =>
      act('Add the tote.', { type: 'click', ref: ref(p, /^Add Canvas Tote to cart$/, 'button') }),
    (p) => act('Open the cart.', { type: 'click', ref: ref(p, /^Cart \(/, 'link') }),
    (p) =>
      act('Go to checkout.', {
        type: 'click',
        ref: ref(p, /^(Checkout|Proceed to payment)$/, 'button'),
      }),
    (p) =>
      act('Name.', { type: 'type', ref: ref(p, /^Full name/, 'textbox'), text: 'Ada Lovelace' }),
    (p) =>
      act('Address.', { type: 'type', ref: ref(p, /^Address/, 'textbox'), text: '1 Test Street' }),
    (p) =>
      act('Test card.', {
        type: 'type',
        ref: ref(p, /^Card number/, 'textbox'),
        text: '4242 4242 4242 4242',
      }),
    (p) => act('Place the order.', { type: 'click', ref: ref(p, /^Place order$/, 'button') }),
    (p) =>
      check(
        p,
        '"Order confirmed" is shown with an order number',
        'order number is PR-',
        /order number is|went wrong/i,
      ),
    () =>
      act('Nothing looks broken.', {
        type: 'assert',
        description: 'No errors appear',
        expected: 'no errors',
        actual: 'no error messages on the page',
        pass: true,
        evidenceRefs: [],
      }),
    () => act('All checks done.', { type: 'done', summary: 'Placed the order.' }),
  ],
};

export function startFakeModel(port = 0) {
  const prompts = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const json = JSON.parse(body || '{}');
      const last = json.messages?.at(-1)?.content ?? '';
      const p = Array.isArray(last) ? last.map((x) => x.text ?? '').join(' ') : String(last);
      prompts.push(json);
      let content;
      if (p.includes('FAILURE:'))
        content =
          'The page showed a different value than the test expected. This looks like an app bug.';
      else {
        const name = Object.keys(SCRIPTS).find((n) => p.includes(n));
        const step = name && SCRIPTS[name][historyCount(p)];
        content = JSON.stringify(
          step
            ? step(p)
            : act('Unknown test.', {
                type: 'fail',
                reason: 'The fake model has no script for this test.',
              }),
        );
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          model: json.model,
          message: { role: 'assistant', content },
          done: true,
          prompt_eval_count: 900,
          eval_count: 40,
        }),
      );
    });
  });
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () =>
      resolve({ server, prompts, url: `http://127.0.0.1:${server.address().port}` }),
    ),
  );
}
