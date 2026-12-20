// Street-aligned visual fits in the 1993 aerial coordinate frame. The original
// geodata trace is preserved. These are not measured cadastral boundaries.
// Width allowances: Jervois 15m, Cable 12.5m, main side roads 9m,
// minor cross streets 6m from centreline, including a nominal footpath.
// Large reductions are explicitly flagged for archival review.
export const STREET_FITS = {
  "MFC annex": {pts:[[-120.53,175.3],[-120.53,154.76],[-72.03,154.76],[-72.03,177.59],[-117.27,177.59]],street:"Wakefield",major:false},
  "Central Library": {pts:[[-213.96,28.53],[-213.96,-66.33],[-179.45,-66.33],[-165.87,-61.28],[-149.77,-14.26],[-147.99,14.27]],street:"Harris",major:false},
  "Wakefield tower": {pts:[[-199.69,109.49],[-199.69,105.91],[-147.98,105.91],[-147.98,136.22],[-170.59,136.22]],street:"Wakefield",major:false},
  "Jervois white tower": {pts:[[-111.04,-139.54],[-111.04,-159.29],[-84.64,-152.61],[-84.64,-139.54]],street:"Jervois / Willeston",major:false},
  "Curved office": {pts:[[-128.33,-124.03],[-128.33,-164.21],[-109.79,-157.71],[-106.93,-124.03]],street:"Willeston",major:false},
  "Grey office": {pts:[[-160.87,-188.35],[-160.87,-202.21],[-130.2,-202.21],[-130.2,-177.59]],street:"Willeston",major:true},
  "Car park building": {pts:[[-145.85,-183.08],[-145.85,-223.95],[-96.32,-223.95],[-90.57,-191.1],[-90.57,-178.3],[-132.23,-178.3]],street:"Jervois / Willeston",major:false},
  "Jervois glass tower": {pts:[[-129.64,-259.18],[-129.64,-287.87],[-106,-282.31],[-102.89,-262.85],[-102.89,-259.18]],street:"Jervois / Hunter",major:false},
  "Dark glass tower": {pts:[[-185.04,-317.31],[-185.04,-332.78],[-133.33,-332.78],[-133.33,-301.07],[-153.28,-305.76]],street:"Hunter",major:true},
  "Hunter St tower": {pts:[[-147.91,-322.12],[-147.91,-348.86],[-116.35,-348.86],[-112.34,-322.12]],street:"Jervois",major:false},
  "Hunter St brick": {pts:[[-146.16,-339.51],[-146.16,-400.13],[-144.19,-400.13],[-123.32,-395.34],[-117.63,-357.4],[-117.63,-339.51]],street:"Jervois / Grey",major:false},
  "Hunter St office": {pts:[[-192.82,-338.02],[-192.82,-407.2],[-171.67,-407.2],[-156.45,-402.89],[-156.45,-338.02]],street:"Grey",major:false},
  "Octagonal tower (Customhouse)": {pts:[[-200.36,-482.8],[-153.47,-467.17],[-153.47,-451.62],[-201.76,-451.62]],street:"Panama / Featherston",major:true},
  "Customhouse block": {pts:[[-192.59,-545.41],[-158.66,-545.41],[-128.22,-534.63],[-128.22,-501.55],[-198.52,-501.55]],street:"Brandon / Featherston",major:false},
  "Brick (Customhouse)": {pts:[[-147.04,-554.03],[-147.04,-582.63],[-110.67,-582.63],[-110.67,-553.75],[-146.26,-553.75]],street:"Brandon",major:false},
  "Rotated white tower": {pts:[[-132.39,-595.09],[-125.23,-613.46],[-100.54,-601.6],[-106.71,-586.18]],street:"Johnston",major:false},
  "Harbour House": {pts:[[-110.14,-629.99],[-110.14,-681.69],[-90.24,-681.69],[-68.06,-673.89],[-68.06,-640.49],[-72.61,-629.99]],street:"Customhouse / Waring Taylor",major:false},
  "Customhouse office": {pts:[[-145.7,-632.59],[-145.7,-652.67],[-109.68,-652.67],[-109.68,-621.6]],street:"Johnston",major:false},
  "Customhouse office 2": {pts:[[-147.39,-648.2],[-147.39,-690.28],[-114.37,-690.28],[-106.74,-687.25],[-106.74,-648.2]],street:"Waring Taylor",major:false},
  "Big Customhouse block": {pts:[[-125.04,-709.94],[-125.04,-767.17],[-96.66,-760.23],[-67.11,-750.38],[-50.5,-743.44],[-50.5,-709.94]],street:"Ballance",major:false},
  "Red roof 2": {pts:[[-145.61,-744.21],[-145.61,-758.32],[-137.62,-769.88],[-113.16,-761.73],[-113.16,-744.21]],street:"Ballance / Featherston",major:false},
  "Waterloo brick": {pts:[[-75.26,-765.74],[-62.64,-806.55],[-45.41,-781.76],[-52.78,-758.25]],street:"Whitmore / Ballance",major:false},
  "Waterloo white": {pts:[[-51,-756.65],[-51,-773.1],[-35.15,-773.1],[-24.17,-761.12],[-26.75,-753.84],[-44.27,-753.84]],street:"Whitmore / Ballance",major:false},
  "Featherston towers": {pts:[[-129.8,-801.07],[-129.8,-850.63],[-93.28,-850.63],[-93.24,-850.57],[-129.72,-801.07]],street:"Whitmore / Featherston",major:true},
  "Featherston 2": {pts:[[-117.43,-846.06],[-117.43,-882.44],[-115.39,-882.44],[-93.24,-850.57],[-96.57,-846.06]],street:"Whitmore / Featherston",major:true},
  "Cable St S block": {pts:[[47.43,270.65],[47.43,225.01],[57.05,225.01],[76.11,236.68],[60.79,270.65]],street:"Cable / Taranaki",major:false},
  "Cable St warehouse S": {pts:[[218.67,391.35],[228.22,324.51],[239.82,326.29],[257.98,332.1],[242.44,371.75],[232,396.87]],street:"Cable / Wakefield / Tory",major:true},
  "Cable St low": {pts:[[298.46,317.43],[298.46,283.5],[335.2,283.5],[335.2,320.94],[311.45,320.94]],street:"Cable",major:false},
  "Cable St skylit shed": {pts:[[272.43,413.28],[272.43,355.52],[339.22,355.52],[370.49,364.9],[370.49,427.2],[307.23,427.2]],street:"Cable / Wakefield",major:false},
  "Cable St S 2": {pts:[[106.97,320.94],[121.24,271.02],[141.77,276.62],[153.66,283.99],[158.7,287.42],[146.2,328.07]],street:"Cable",major:false},
  "Cable St skylit shed (remaining block)": {pts:[[272.43,389],[370.49,389],[370.49,427.2],[307.23,427.2],[272.43,413.28]],street:"Wakefield",major:false},
};
export const TERMINAL_DIMENSIONS = Object.freeze({length:224,mainLength:191,width:16.8});
// GWRC 2007 consent WGN080117/WGN080120, urban design review §§2.5.16–18:
// https://www.gw.govt.nz/assets/Documents/2009/07/4948_CapitalWharfLimi_s9964.pdf
// The original building is 224m overall, 191m main volume and 16.8m wide.
// Position follows the 1988 Clyde Quay wharf trace, not the 2014 apartments.
// The exact southern wing plan is still approximate.
export const TERMINAL_ANGLE = Math.atan2(211,37);
export function terminalFootprint(){
  const c=Math.cos(TERMINAL_ANGLE),s=Math.sin(TERMINAL_ANGLE);
  const {length,width}=TERMINAL_DIMENSIONS;
  const x=565+length/2*c,z=50+length/2*s;
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+i*length/2*c-j*width/2*s,z+i*length/2*s+j*width/2*c]);
}
export const NEEDS_ARCHIVE_REVIEW = ["AMP Building","Herd St Post & Telegraph building","Clyde Quay boatsheds east","Royal Port Nicholson Yacht Club"];
export function applyStreetFit(b){
  if(b.name==='Overseas Passenger Terminal')return {...b,pts:terminalFootprint(),frontAngle:TERMINAL_ANGLE,from:1964,until:2011,fitNote:'Original OPT: 224m overall, 191m main volume, 16.8m wide (2007 GWRC consent); location and height approximate.'};
  const fit=STREET_FITS[b.name];
  if(!fit)return NEEDS_ARCHIVE_REVIEW.includes(b.name)?{...b,fitNote:'Possible street overlap; named landmark retained pending archival footprint verification.'}:b;
  return {...b,pts:fit.pts.map(p=>[...p]),style:b.style==='banded'?'brick':b.style,fitNote:'Street-aligned visual fit: '+fit.street+'. '+(fit.major?'Large reduction; original building size needs archival verification.':'Approximate footprint, not a surveyed boundary.')};
}
