// Referências publicadas no Folder VTZZ, agrupadas pelas cores comerciais.
export const folderProductGroups = [
  { label: 'Grupo 1', color: 'Verde', swatch: '#22c55e', skus: [
    '2120', '2200', '72930', '1250', '3110',
  ] },
  { label: 'Grupo 2', color: 'Amarelo', swatch: '#f8b82c', skus: [
    '1270', '3100', '3590', '8000', '8250',
  ] },
  { label: 'Grupo 3', color: 'Rosa', swatch: '#ec4899', skus: [
    '2400', '2480', '2580', '2810', '3000', '3810',
  ] },
  { label: 'Grupo 4', color: 'Laranja', swatch: '#f97316', skus: [
    '1000', '2100', '2180', '2210', '8040', '8260',
  ] },
  { label: 'Grupo 5', color: 'Azul', swatch: '#3b82f6', skus: [
    '1280', '2256', '2326', '3090', '3530', '8020', '8270',
  ] },
  { label: 'Grupo 6', color: 'Dourado', swatch: '#ca8a04', skus: [
    '1336', '1336T-AB', '1336T-CF', '1336T-LV', '1336T-VD', '1336T-VM',
    '1456', '1456T-AB', '1456T-CF', '1456T-LV', '1456T-VD', '1456T-VM',
    '1476', '1476T-AB', '1476T-CF', '1476T-LV', '1476T-VD', '1476T-VM',
    '1496', '1496C-CB', '1496C-CL', '1496C-ES', '1496T-AB', '1496T-CF', '1496T-LV', '1496T-VD', '1496T-VM',
    '1516', '1516T-AB', '1516T-CF', '1516T-LV', '1516T-VD', '1516T-VM',
  ] },
  { label: 'Grupo 7', color: 'Verde-água', swatch: '#2dd4bf', skus: [
    '2410', '2490', '2590', '2800', '3010', '3800', '7110', '7170',
  ] },
  { label: 'Grupo 8', color: 'Roxo', swatch: '#7e22ce', skus: [
    '1340', '1460', '1480', '1500', '1520',
  ] },
  { label: 'Grupo 9', color: 'Vermelho', swatch: '#dc2626', skus: ['1720'] },
  { label: 'Grupo 10', color: 'Pêssego', swatch: '#f37b5a', skus: ['1730', '1740'] },
  { label: 'Grupo 11', color: 'Lilás', swatch: '#c4b5fd', skus: ['1750'] },
];

const folderSkus = new Set(folderProductGroups.flatMap(group => group.skus));

export function getFolderProductImageUrl(sku: string): string | undefined {
  const reference = sku.trim().toUpperCase();
  return folderSkus.has(reference) ? `/folder-vtzz/products/${reference}.png` : undefined;
}
