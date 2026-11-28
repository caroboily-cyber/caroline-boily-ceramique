const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { idOf } = require('./lib/resolve');

const KEEP = 6; // nombre de paiements récents mémorisés par produit, pour ne jamais compter deux fois

async function decrement(sessionId) {
  const items = await stripe.checkout.sessions.listLineItems(sessionId, { limit: 100 });
  for (const li of items.data) {
    if (!li.price || !li.quantity) continue;
    const productId = idOf(li.price.product);
    const p = await stripe.products.retrieve(productId);
    const current = parseInt(p.metadata && p.metadata.stock, 10);
    if (!Number.isFinite(current)) continue; // produit sans suivi de stock (ex.: livraison)

    const processed = (p.metadata.processed || '').split(',').filter(Boolean);
    if (processed.includes(sessionId)) continue;

    processed.push(sessionId);
    await stripe.products.update(productId, {
      metadata: {
        stock: String(Math.max(0, current - li.quantity)),
        processed: processed.slice(-KEEP).join(','),
      },
    });
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  let evt;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
    evt = stripe.webhooks.constructEvent(
      raw,
      event.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    return { statusCode: 400, body: `Signature invalide: ${err.message}` };
  }

  if (evt.type === 'checkout.session.completed' || evt.type === 'checkout.session.async_payment_succeeded') {
    const session = evt.data.object;
    if (session.payment_status === 'paid') {
      try {
        await decrement(session.id);
      } catch (err) {
        return { statusCode: 500, body: err.message }; // Stripe réessaiera plus tard
      }
    }
  }
  return { statusCode: 200, body: 'ok' };
};
