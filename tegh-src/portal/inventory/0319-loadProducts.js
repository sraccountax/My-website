  async function loadProducts(){if(productsCache)return productsCache;try{productsCache=(await api('portal/products')).items||[];return productsCache}catch{productsCache=null;return[]}}
