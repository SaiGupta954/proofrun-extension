import type { Plan } from '@/agent/schemas';

/** The demo shop that ships with Proofrun (`pnpm demo`). */
export const DEMO_URL = 'http://localhost:4173';
/** The demo shop's account. Test data only, never a real login. */
export const DEMO_SECRETS = { TEST_EMAIL: 'demo@proofrun.test', TEST_PASSWORD: 'proofrun-demo' };

export const DEMO_TEST =
  'Log in as {{TEST_EMAIL}} with password {{TEST_PASSWORD}}, add "Blue T-shirt" to the cart, go to the cart, and check that the total is $25.00 and no errors appear.';

export interface ExampleTest {
  id: string;
  name: string;
  /** Path on the demo shop where the test starts. */
  path: string;
  test: string;
  plan: Plan;
  /** The bug switch that makes this test fail. */
  breaksWith: string;
}

/** Five tests for the demo shop, with reviewed plans so they run without a planning call. */
export const DEMO_TESTS: ExampleTest[] = [
  {
    id: 'demo-login',
    name: 'Login works',
    path: '/#/login',
    test: 'Log in as {{TEST_EMAIL}} with password {{TEST_PASSWORD}} and check that the shop welcomes the user by name.',
    plan: {
      title: 'Login works',
      steps: [
        'Type {{TEST_EMAIL}} into Email',
        'Type {{TEST_PASSWORD}} into Password',
        'Click Sign in',
      ],
      assertions: ['A welcome message with the user\'s name ("Demo") is shown'],
    },
    breaksWith: 'login-rejects',
  },
  {
    id: 'demo-cart-total',
    name: 'Cart total',
    path: '/#/shop',
    test: 'Add "Blue T-shirt" to the cart, open the cart, and check that the total is $25.00 and no errors appear.',
    plan: {
      title: 'Cart total is correct',
      steps: ['Click "Add to cart" on Blue T-shirt', 'Open the cart'],
      assertions: ['The cart contains Blue T-shirt', 'The total is $25.00', 'No errors appear'],
    },
    breaksWith: 'wrong-total, add-wrong-item or console-error',
  },
  {
    id: 'demo-search',
    name: 'Search',
    path: '/#/shop',
    test: 'Search for "mug" and check that only the Coffee Mug is listed, priced $12.00, with an enabled Add to cart button.',
    plan: {
      title: 'Search finds the mug',
      steps: ['Type "mug" into Search products'],
      assertions: [
        'Coffee Mug is listed and the other products are not',
        'The Coffee Mug price is $12.00',
        'Its Add to cart button is enabled',
      ],
    },
    breaksWith: 'slow-products (passes if the agent waits)',
  },
  {
    id: 'demo-promo',
    name: 'Promo code',
    path: '/#/shop',
    test: 'Add "Blue T-shirt" to the cart, open the cart, apply the promo code SAVE10, and check that the total drops to $22.50.',
    plan: {
      title: 'SAVE10 gives 10% off',
      steps: [
        'Click "Add to cart" on Blue T-shirt',
        'Open the cart',
        'Type SAVE10 into Promo code',
        'Click Apply',
      ],
      assertions: ['A message says the promo code was applied', 'The total is $22.50'],
    },
    breaksWith: 'promo-ignored',
  },
  {
    id: 'demo-checkout',
    name: 'Checkout',
    path: '/#/login',
    test: 'Log in as {{TEST_EMAIL}} / {{TEST_PASSWORD}}, add "Canvas Tote" to the cart, check out with name "Ada Lovelace", address "1 Test Street" and the test card 4242 4242 4242 4242, and check that an order number is shown and no errors appear.',
    plan: {
      title: 'Checkout completes',
      steps: [
        'Log in with {{TEST_EMAIL}} and {{TEST_PASSWORD}}',
        'Click "Add to cart" on Canvas Tote',
        'Open the cart and click Checkout',
        'Fill in name "Ada Lovelace", address "1 Test Street" and card 4242 4242 4242 4242',
        'Click Place order',
      ],
      assertions: ['"Order confirmed" is shown with an order number', 'No errors appear'],
    },
    breaksWith: 'checkout-500 (or renamed-checkout, which self-heals)',
  },
];

export const EXAMPLE_PROMPTS = [
  { label: 'Login works', text: DEMO_TESTS[0]!.test },
  { label: 'Cart total', text: DEMO_TEST },
  { label: 'Search', text: DEMO_TESTS[2]!.test },
];
