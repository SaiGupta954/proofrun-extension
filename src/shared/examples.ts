/** Sample tests shown in onboarding and empty states. The full set of five demo-shop tests lands in Phase 7. */
export const DEMO_TEST =
  'Log in as {{TEST_EMAIL}} with password {{TEST_PASSWORD}}, add "Blue T-shirt" to the cart, go to checkout, and check that the total is $25.00 and no errors appear.';

export const EXAMPLE_PROMPTS = [
  {
    label: 'Login works',
    text: 'Log in as {{TEST_EMAIL}} / {{TEST_PASSWORD}} and check that the dashboard greets the user by name.',
  },
  { label: 'Cart total', text: DEMO_TEST },
  {
    label: 'Search',
    text: 'Search for "mug", open the first result, and check that the price is shown and the Add to cart button is enabled.',
  },
];
