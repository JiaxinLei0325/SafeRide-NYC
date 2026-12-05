import type {FeatureCollection} from 'geojson';
export type Station={id:string;name:string;borough:string;routes:string[];lat:number;lng:number};
export type Row={station_complex_id:string;date:string;incidents:number|null;ridership:number|null;temperature:number|null;precipitation:number|null};
export type Filters={query:string;route:string;borough:string;start:string;end:string};
export type Model={model_name:string;explanation_method:string;evaluation_period:string;sample_size:number;scope:'global'|'station';station_complex_id?:string;features:{name:string;importance:number}[];metrics:Record<string,number>;interpretation_notes:string[];limitations:string[]};
export type Resource={name:string;category:string;lat:number;lng:number;source:string};
export type Geography={stations:Station[];lines:FeatureCollection|null;boroughs:FeatureCollection|null;issues:string[]};
export type Mode='none'|'research'|'demo';
