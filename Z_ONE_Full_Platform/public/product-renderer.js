(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ProductRenderer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function safeImageUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(String(value || ''), 'http://localhost');
      return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  }

  function createProductCard(doc, product, index, money) {
    const article = doc.createElement('article');
    article.className = 'product-card';

    const art = doc.createElement('div');
    art.className = 'product-art';
    const imageUrl = safeImageUrl(product.image);
    if (imageUrl) {
      const image = doc.createElement('img');
      image.src = imageUrl;
      image.alt = String(product.name || '');
      image.style.cssText = 'width:100%;height:100%;object-fit:cover';
      art.appendChild(image);
    } else {
      const symbol = doc.createElement('div');
      symbol.className = 'product-symbol';
      symbol.textContent = ['▦', '◈', '▤', '₿', '⌁', '◇'][index % 6];
      art.appendChild(symbol);
    }

    const body = doc.createElement('div');
    body.className = 'product-body';
    const meta = doc.createElement('div');
    meta.className = 'product-meta';
    const category = doc.createElement('span');
    category.textContent = String(product.category || '');
    const tag = doc.createElement('span');
    tag.textContent = String(product.tag || 'Z ONE');
    meta.appendChild(category);
    meta.appendChild(tag);

    const name = doc.createElement('h3');
    name.textContent = String(product.name || '');
    const description = doc.createElement('p');
    description.textContent = String(product.desc || '');

    const bottom = doc.createElement('div');
    bottom.className = 'product-bottom';
    const price = doc.createElement('b');
    price.className = 'price';
    price.textContent = money(product.price);
    const button = doc.createElement('button');
    button.className = 'add-btn';
    button.dataset.add = String(product.id || '');
    button.disabled = Number(product.stock) <= 0;
    button.textContent = button.disabled ? 'غير متوفر' : 'أضف للسلة +';
    bottom.appendChild(price);
    bottom.appendChild(button);

    body.appendChild(meta);
    body.appendChild(name);
    body.appendChild(description);
    body.appendChild(bottom);
    article.appendChild(art);
    article.appendChild(body);
    return article;
  }

  return { safeImageUrl, createProductCard };
});
