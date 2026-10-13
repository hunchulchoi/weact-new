/** Navigation ignores incidental parameters; API parsers remain strict. */
export function navigationQuery(value:unknown,allowed:readonly string[]):Record<string,string|string[]|undefined>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw new Error('Invalid navigation query');
 const descriptors=Object.getOwnPropertyDescriptors(value),result:Record<string,string|string[]|undefined>={};
 for(const key of allowed){const field=descriptors[key];if(!field)continue;if(!Object.hasOwn(field,'value'))throw new Error('Invalid navigation query');result[key]=field.value;}
 return result;
}
