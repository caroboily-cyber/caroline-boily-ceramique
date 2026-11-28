const PRODUCTS = require('./products');

const cache = {};

const idOf = (x) => (typeof x === 'string' ? x : x && x.id);

// Complète { product, price } depuis le lien de paiement quand ils ne sont pas dans products.js.
async function resolveIds(stripe, name) {
  const cfg = PRODUCTS[name];
  if (!cfg) return null;
  if (cfg.product && cfg.price) return { product: cfg.product, price: cfg.price };
  if (!cache[name]) {
    const items = await stripe.paymentLinks.listLineItems(cfg.link, { limit: 1 });
    const li = items.data[0];
    cache[name] = { product: cfg.product || idOf(li.price.product), price: cfg.price || li.price.id };
  }
  return cache[name];
}

module.exports = { PRODUCTS, resolveIds, idOf };
