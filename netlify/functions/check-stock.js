const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { PRODUCTS, resolveIds } = require('./lib/resolve');

// Stock = champ « stock » (métadonnée) du produit Stripe, baissé par stripe-webhook.js à chaque paiement.
// Sans champ « stock » sur un produit, on retombe sur la limite du lien de paiement.
async function stockFor(name, cfg) {
  const { product } = await resolveIds(stripe, name);
  const p = await stripe.products.retrieve(product);
  const n = parseInt(p.metadata && p.metadata.stock, 10);
  if (Number.isFinite(n)) return Math.max(0, n);

  const link = await stripe.paymentLinks.retrieve(cfg.link);
  const limit = link.restrictions?.completed_sessions?.limit ?? null;
  const count = link.restrictions?.completed_sessions?.count ?? 0;
  if (!link.active) return 0;
  if (limit !== null) return limit - count;
  return null;
}

exports.handler = async () => {
  try {
    const stock = {};
    await Promise.all(
      Object.entries(PRODUCTS).map(async ([name, cfg]) => {
        try {
          stock[name] = await stockFor(name, cfg);
        } catch (e) {
          // un produit en erreur n'empêche pas les autres de s'afficher
        }
      })
    );
    return {
      statusCode: 200,
      headers: { 'Cache-Control': 'no-store' },
      body: JSON.stringify(stock),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
