import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { resolveProductImageUrl } from '../../data/driveProductImages';
import type { Product } from '../../types';
import { useBrand } from '../layout/TenantBrand';

export function ProductPhoto({ product }: { product: Pick<Product, 'sku' | 'name' | 'imageUrl'> }) {
  const { brand } = useBrand();
  const url = brand.slug === 'vitazza' ? resolveProductImageUrl(product.sku, product.imageUrl) : product.imageUrl || undefined;
  return <ProductThumbnail key={url} url={url} name={product.name} />;
}

function ProductThumbnail({ url, name }: { url?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <div className="vz-product-photo vz-product-photo-empty">
    <ImageOff size={22} aria-hidden="true" />
    <span>Foto indisponível</span>
  </div>;

  return <a href={url} target="_blank" rel="noreferrer" className="vz-product-photo" aria-label={`Ampliar foto de ${name}`}>
    <img src={url} alt={name} width={600} height={600} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  </a>;
}
