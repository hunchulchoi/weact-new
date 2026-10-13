const UUID='[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';
export const ANIMAL_OWNED_PHOTO=new RegExp(`^/api/cms/animal-media/(${UUID})\\?variant=detail_960&sha=([a-f0-9]{64})$`);
export const ANIMAL_PUBLIC_PHOTO=new RegExp(`^/public/animal-photos/(${UUID})\\?variant=card_640&position=(0|[1-9][0-9]?)&galleryVersion=([a-f0-9]{64})$`);
export function animalPhotosValue(value:unknown):string[]{if(!Array.isArray(value)||value.length>40||new Set(value).size!==value.length||value.some(src=>typeof src!=='string'||!ANIMAL_OWNED_PHOTO.test(src)&&!ANIMAL_PUBLIC_PHOTO.test(src)))throw new Error('Invalid animal photos');return [...value];}
