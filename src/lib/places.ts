import type { Flora, Place } from './types'
const c: Flora = 'conifer', b: Flora = 'broadleaf', p: Flora = 'palm'
type Row = [string, string, number, number, number, Flora]
const R: Row[] = [
  ['Tromsø','Norway',69.65,18.96,1,c],['Alta','Norway',69.97,23.27,.6,c],['Honningsvåg','Norway',70.98,25.97,.45,c],['Vardø','Norway',70.37,31.11,.25,c],
  ['Svolvær','Norway',68.23,14.57,1,c],['Bodø','Norway',67.28,14.4,.8,c],['Longyearbyen','Svalbard',78.22,15.65,.9,c],['Røros','Norway',62.57,11.38,.4,c],
  ['Bergen','Norway',60.39,5.32,.7,c],['Abisko','Sweden',68.35,18.83,.9,c],['Kiruna','Sweden',67.86,20.22,.45,c],['Jokkmokk','Sweden',66.61,19.83,.3,c],
  ['Östersund','Sweden',63.18,14.64,.35,c],['Inari','Finland',68.91,27.03,.25,c],['Rovaniemi','Finland',66.5,25.73,.25,c],['Kilpisjärvi','Finland',69.05,20.79,.8,c],
  ['Kuusamo','Finland',65.96,29.19,.3,c],['Murmansk','Russia',68.97,33.08,.35,c],['Naryan-Mar','Russia',67.64,53.01,.1,c],['Vorkuta','Russia',67.5,64.05,.2,c],
  ['Salekhard','Russia',66.53,66.6,.2,c],['Norilsk','Russia',69.35,88.2,.35,c],['Dikson','Russia',73.51,80.55,.12,c],['Tiksi','Russia',71.64,128.87,.35,c],['Khatanga','Russia',71.98,102.47,.15,c],
  ['Yakutsk','Russia',62.03,129.73,.2,c],['Pevek','Russia',69.7,170.31,.5,c],['Anadyr','Russia',64.73,177.51,.3,c],['Arkhangelsk','Russia',64.54,40.54,.1,c],
  ['Reykjavík','Iceland',64.15,-21.94,.5,c],['Akureyri','Iceland',65.68,-18.1,.8,c],['Vík','Iceland',63.42,-19.01,.7,c],['Ísafjörður','Iceland',66.07,-23.13,.9,c],['Höfn','Iceland',64.25,-15.21,.8,c],
  ['Tórshavn','Faroe Islands',62.01,-6.77,.7,c],['Lerwick','Scotland',60.15,-1.14,.3,c],['Stornoway','Scotland',58.21,-6.39,.3,c],['Aviemore','Scotland',57.19,-3.83,.55,c],
  ['Nuuk','Greenland',64.18,-51.72,.8,c],['Kangerlussuaq','Greenland',67.01,-50.69,.6,c],['Ilulissat','Greenland',69.22,-51.1,.5,c],['Tasiilaq','Greenland',65.61,-37.64,1,c],['Qaqortoq','Greenland',60.72,-46.04,.7,c],
  ['Iqaluit','Canada',63.75,-68.52,.3,c],['Kuujjuaq','Canada',58.1,-68.4,.25,c],['Churchill','Canada',58.77,-94.16,.08,c],['Yellowknife','Canada',62.45,-114.37,.15,c],['Whitehorse','Canada',60.72,-135.06,.75,c],
  ['Inuvik','Canada',68.36,-133.72,.2,c],['Dawson City','Canada',64.06,-139.43,.6,c],['Fort McMurray','Canada',56.73,-111.38,.15,c],['Jasper','Canada',52.87,-118.08,1,c],['Banff','Canada',51.18,-115.57,1,c],
  ['Whistler','Canada',50.12,-122.95,1,c],['St. John’s','Canada',47.56,-52.71,.3,c],['Québec City','Canada',46.81,-71.21,.35,c],['Thunder Bay','Canada',48.38,-89.25,.3,c],['Vancouver','Canada',49.28,-123.12,.7,c],
  ['Fairbanks','Alaska',64.84,-147.72,.4,c],['Utqiaġvik','Alaska',71.29,-156.79,.04,c],['Coldfoot','Alaska',67.25,-150.17,.8,c],['Nome','Alaska',64.5,-165.41,.4,c],['Anchorage','Alaska',61.22,-149.9,.8,c],['Juneau','Alaska',58.3,-134.42,.9,c],
  ['Duluth','United States',46.79,-92.1,.25,c],['Marquette','United States',46.54,-87.4,.25,c],['Buffalo','United States',42.89,-78.88,.12,b],['Stowe','United States',44.47,-72.69,.6,c],['Bar Harbor','United States',44.39,-68.2,.4,c],
  ['Jackson Hole','United States',43.48,-110.76,1,c],['Mammoth Lakes','United States',37.65,-118.97,.95,c],['Flagstaff','United States',35.2,-111.65,.5,c],['Alta, Utah','United States',40.59,-111.64,1,c],['Seattle','United States',47.61,-122.33,.6,c],
  ['Forks','United States',47.95,-124.39,.5,c],['Big Bend','United States',29.25,-103.25,.6,b],['Asheville','United States',35.6,-82.55,.45,b],['New Orleans','United States',29.95,-90.07,.03,b],['Hilo','Hawaii',19.72,-155.08,.5,p],['Mauna Kea','Hawaii',19.82,-155.47,.5,b],
  ['Chamonix','France',45.92,6.87,1,c],['Zermatt','Switzerland',46.02,7.75,1,c],['Innsbruck','Austria',47.27,11.4,1,c],['Zakopane','Poland',49.3,19.95,.85,c],['Cortina d’Ampezzo','Italy',46.54,12.14,1,c],
  ['Bled','Slovenia',46.37,14.11,.75,c],['Sarajevo','Bosnia and Herzegovina',43.86,18.41,.6,c],['Bansko','Bulgaria',41.84,23.49,.9,c],['Mestia','Georgia',43.04,42.73,1,c],['Erzurum','Türkiye',39.9,41.27,.6,c],['Rize','Türkiye',41.02,40.52,.7,b],
  ['Galway','Ireland',53.27,-9.06,.3,b],['Keswick','England',54.6,-3.13,.6,b],['Porto','Portugal',41.15,-8.61,.25,b],['Santiago de Compostela','Spain',42.88,-8.54,.35,b],['La Palma','Canary Islands',28.71,-17.91,.6,b],['Ponta Delgada','Azores',37.74,-25.67,.4,b],
  ['Amsterdam','Netherlands',52.37,4.9,.02,b],['Kotor','Montenegro',42.42,18.77,.9,b],['Athens','Greece',37.98,23.73,.35,b],['Tenerife','Canary Islands',28.3,-16.51,.7,b],
  ['Niseko','Japan',42.8,140.69,.7,c],['Sapporo','Japan',43.06,141.35,.45,c],['Aomori','Japan',40.82,140.75,.5,c],['Hakuba','Japan',36.7,137.86,1,c],['Shirakawa-go','Japan',36.26,136.91,.75,c],['Kyoto','Japan',35.01,135.77,.45,b],['Yakushima','Japan',30.35,130.53,.7,b],
  ['Petropavlovsk','Russia',53.02,158.65,.9,c],['Yuzhno-Sakhalinsk','Russia',46.96,142.74,.45,c],['Harbin','China',45.8,126.53,.05,c],['Lijiang','China',26.87,100.23,.95,c],['Ulaanbaatar','Mongolia',47.89,106.91,.5,c],['Almaty','Kazakhstan',43.24,76.89,.95,c],
  ['Gulmarg','India',34.05,74.38,1,c],['Leh','India',34.15,77.58,1,c],['Manali','India',32.24,77.19,1,c],['Namche Bazaar','Nepal',27.8,86.71,1,c],['Cherrapunji','India',25.28,91.72,.5,b],['Munnar','India',10.09,77.06,.6,b],['Mumbai','India',19.08,72.88,.1,p],['Kandy','Sri Lanka',7.29,80.64,.45,p],
  ['Singapore','Singapore',1.35,103.82,.04,p],['Kuching','Malaysia',1.55,110.36,.3,p],['Bogor','Indonesia',-6.6,106.8,.6,p],['Ubud','Bali',-8.51,115.26,.35,p],['Padang','Indonesia',-.95,100.35,.55,p],['Legazpi','Philippines',13.14,123.73,.6,p],['Hoi An','Vietnam',15.88,108.34,.25,p],['Luang Prabang','Laos',19.89,102.13,.5,p],
  ['Taipei','Taiwan',25.03,121.57,.4,b],['Hong Kong','China',22.32,114.17,.4,b],['Pohnpei','Micronesia',6.88,158.22,.5,p],['Suva','Fiji',-18.14,178.44,.35,p],['Cairns','Australia',-16.92,145.77,.4,p],['Darwin','Australia',-12.46,130.84,.02,p],
  ['Uluru','Australia',-25.34,131.03,.12,b],['Hobart','Tasmania',-42.88,147.33,.5,b],['Melbourne','Australia',-37.81,144.96,.05,b],['Tekapo','New Zealand',-44,170.48,.8,c],['Milford Sound','New Zealand',-44.67,167.93,1,b],['Invercargill','New Zealand',-46.41,168.35,.1,b],['Queenstown','New Zealand',-45.03,168.66,.9,c],
  ['McMurdo Station','Antarctica',-77.85,166.67,.6,c],['Ushuaia','Argentina',-54.8,-68.3,.9,c],['Bariloche','Argentina',-41.13,-71.31,.85,c],['Puerto Natales','Chile',-51.73,-72.51,.85,c],['Valdivia','Chile',-39.81,-73.25,.3,b],['San Pedro de Atacama','Chile',-22.91,-68.2,.7,b],['Uyuni','Bolivia',-20.46,-66.83,.2,b],
  ['Cusco','Peru',-13.53,-71.97,.7,b],['Quibdó','Colombia',5.69,-76.66,.3,p],['Mindo','Ecuador',-.05,-78.77,.65,b],['Manaus','Brazil',-3.12,-60.02,.02,p],['Belém','Brazil',-1.46,-48.5,.01,p],['Paraty','Brazil',-23.22,-44.71,.5,p],['Monteverde','Costa Rica',10.3,-84.82,.5,b],['Tortuguero','Costa Rica',10.54,-83.5,.05,p],
  ['Roseau','Dominica',15.3,-61.39,.6,p],['Douala','Cameroon',4.05,9.7,.15,p],['Monrovia','Liberia',6.3,-10.8,.1,p],['Kisangani','DR Congo',.52,25.2,.05,p],['Fort Portal','Uganda',.67,30.27,.7,b],['Andasibe','Madagascar',-18.93,48.42,.35,b],['Sutherland','South Africa',-32.38,20.81,.4,b],['Cape Town','South Africa',-33.92,18.42,.7,b],
  ['NamibRand','Namibia',-24.94,16.05,.5,b],['Merzouga','Morocco',31.1,-4.01,.3,p],['Ifrane','Morocco',33.53,-5.11,.45,c],['Wadi Rum','Jordan',29.58,35.42,.6,p],['Maseru','Lesotho',-29.31,27.48,.6,b],
]
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/ð/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
export const PLACES: Place[] = R.map(([name, country, lat, lon, relief, flora]) => ({ id: slug(name), name, country, lat, lon, relief, flora }))

export function kmBetween(aLat: number, aLon: number, bLat: number, bLon: number) {
  const D = Math.PI / 180
  const h = Math.sin(((bLat - aLat) * D) / 2) ** 2 + Math.cos(aLat * D) * Math.cos(bLat * D) * Math.sin(((bLon - aLon) * D) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
