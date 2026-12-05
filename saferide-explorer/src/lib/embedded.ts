import stations from '../../public/data/stations.csv?raw';
import lines from '../../public/data/subway_lines.geojson?raw';
import boroughs from '../../public/data/boroughs.geojson?raw';
const extras=import.meta.glob('../../public/data/*',{query:'?raw',import:'default',eager:true}) as Record<string,string>;
export const bundled:Record<string,string>={'stations.csv':stations,'subway_lines.geojson':lines,'boroughs.geojson':boroughs,...Object.fromEntries(Object.entries(extras).map(([key,value])=>[key.split('/').at(-1)!,value]))};
