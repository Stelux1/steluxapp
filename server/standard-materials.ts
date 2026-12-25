import source from './standard-materials.json' with { type: 'json' };
import { AppError, type Store } from './store.ts';
import type { Row } from '../shared/types.ts';

export const standardMaterials = source.map(row => row.map(value => value ?? '')).map(([materialGroup,articleNo,legacyNo,materialNo,dia,lbs,description,uom,type,part]) => ({
  id: 'standard-' + articleNo, materialGroup, articleNo, legacyNo, materialNo, dia, lbs: lbs === '0' ? '' : lbs,
  description, uom, type: type === '0' ? '' : type, part,
}));
const normalized = (v: unknown) => String(v ?? '').trim().toLowerCase();

// Copy only referenced entries into the workspace so bootstrap and unrelated writes stay small.
export function useStandardMaterial(store: Store, id: string, actor: Parameters<Store['create']>[2]) {
  const standard = standardMaterials.find(item => item.id === id);
  if (!standard) throw new AppError(404, 'Unknown standard material.');
  const {part,type,id: key,...values} = standard;
  return store.transaction(() => {
    const existing = store.list('materials').find(row => normalized(row.materialNo) === normalized(values.materialNo));
    if (existing) {
      if (existing.id !== key) throw new AppError(409, 'Material number already exists. Refresh and choose the existing material.');
      return existing;
    }
    const reference = (resource: string, name: string): Row | undefined => !name ? undefined :
      store.list(resource).find(row => normalized(row.name) === normalized(name)) || store.create(resource, resource === 'material_types' ? {name, standardSystem:'ASME / ASTM', materialGrade:name} : {name},actor);
    const partId = reference('material_parts',part)?.id, typeId = reference('material_types',type)?.id;
    return store.create('materials',{...values,partId,typeId},actor,key);
  });
}
