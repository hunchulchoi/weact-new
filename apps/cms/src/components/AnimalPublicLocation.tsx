import {animalPublicLocation,type AnimalPublicLocationReceipt} from '@/lib/animal-public-location';
import './animal-public-location.css';

export function AnimalPublicLocation({animal,name}:{animal:AnimalPublicLocationReceipt;name?:string}){
 const location=animalPublicLocation(animal);
 return <div className="animal-public-location">
  <span className="animal-public-location__label">{location.label}</span>
  {location.reasons.length>0 && <small className="animal-public-location__reason">{location.reasons.join(' · ')}</small>}
  {location.href && <a className="animal-public-location__link" href={location.href} aria-label={name===undefined?'공개 페이지 보기':name+' 공개 페이지 보기'}>공개 페이지 보기 <span aria-hidden="true">↗</span></a>}
 </div>;
}
