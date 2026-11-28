const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const { resolveIds } = require('./lib/resolve');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  try {
    const { items, successUrl, cancelUrl } = JSON.parse(event.body);

    const shortages = [];
    const lineItems = await Promise.all(
      items.map(async (item) => {
        const ids = await resolveIds(stripe, item.name);
        if (!ids) throw new Error(`Produit inconnu: ${item.name}`);

        const product = await stripe.products.retrieve(ids.product);
        const stock = parseInt(product.metadata && product.metadata.stock, 10);
        if (Number.isFinite(stock) && item.quantity > stock) {
          shortages.push(
            stock <= 0
              ? `« ${item.name} » n'est plus disponible.`
              : `Il ne reste que ${stock} « ${item.name} » en stock.`
          );
        }
        return { price: ids.price, quantity: item.quantity };
      })
    );

    if (shortages.length) {
      return {
        statusCode: 409,
        body: JSON.stringify({
          error: shortages.join('\n') + '\nMerci de modifier votre panier, ou écrivez-moi pour une pièce sur commande.',
        }),
      };
    }

    // Livraison fixe 15$
    lineItems.push({
      price_data: {
        currency: 'cad',
        product_data: { name: 'Livraison — Québec et Canada' },
        unit_amount: 1500,
      },
      quantity: 1,
    });

const session = await stripe.checkout.sessions.create({
  payment_method_types: ['card'],
  line_items: lineItems,
  mode: 'payment',
  success_url: successUrl,
  cancel_url: cancelUrl,
  billing_address_collection: 'required',
  shipping_address_collection: {
    allowed_countries: ['CA'],
  },
});

    return {
      statusCode: 200,
      body: JSON.stringify({ url: session.url }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message }),
    };
  }
};
