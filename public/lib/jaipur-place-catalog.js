// Place names and coordinates from OpenStreetMap via Photon. © OpenStreetMap contributors (ODbL).
// https://www.openstreetmap.org/copyright
const places = [
  ["Raja Park", 26.89664, 75.827107, "Adarsh Nagar"],
  ["Malviya Nagar", 26.859367, 75.809809, "Jaipur"],
  ["Mansarovar", 26.875608, 75.750907, "Nirman Nagar"],
  ["Vaishali Nagar", 26.90957, 75.739173, "Jaipur"],
  ["Jaipur Junction", 26.920789, 75.786654, "Bani Park"],
  ["Hawa Mahal", 26.923932, 75.826865, "Ramganj"],
  ["Jaipur International Airport", 26.828109, 75.807989, "Jaipur"],
  ["Ajmer Road", 26.914607, 75.794416, "Bani Park"],
  ["Albert Hall Museum", 26.911693, 75.819502, "Adarsh Nagar"],
  ["Amer Fort", 26.985471, 75.853968, "Amer Chak No. 1"],
  ["Bani Park", 26.931655, 75.795801, "Jaipur"],
  ["Bapu Bazaar", 26.916464, 75.822775, "Ramganj"],
  ["Birla Mandir", 26.892158, 75.81549, "Adarsh Nagar"],
  ["Chandpole", 26.9266, 75.807892, "Bani Park"],
  ["City Palace", 26.92621, 75.823835, "Ramganj"],
  ["Civil Lines", 26.909678, 75.781249, "Sodala"],
  ["Durgapura", 26.855093, 75.787016, "Gopalpura"],
  ["Gopalpura", 26.867864, 75.805524, "Tonk Phatak"],
  ["Jagatpura", 26.833578, 75.827304, "Jaipur"],
  ["Jal Mahal", 26.953467, 75.846131, "Jaipur"],
  ["Jalupura", 26.919076, 75.803458, "Bani Park"],
  ["Jawahar Circle", 26.839777, 75.800915, "Jaipur"],
  ["Jhotwara", 26.940405, 75.772474, "Jaipur"],
  ["Nirman Nagar", 26.883457, 75.747625, "Jaipur"],
  ["Pratap Nagar", 26.880814, 75.79193, "Tonk Phatak"],
  ["Rambagh", 26.894804, 75.808663, "Adarsh Nagar"],
  ["Ramganj", 26.92119, 75.834931, "Jaipur"],
  ["Sanganer", 26.814622, 75.773187, "Jaipur"],
  ["Sawai Man Singh Hospital", 26.906016, 75.816105, "Adarsh Nagar"],
  ["Shyam Nagar", 26.896477, 75.770628, "Ram Nagar"],
  ["Sikar Road", 27.013721, 75.769176, "Jaipur"],
  ["Sindhi Camp", 26.923305, 75.800635, "Bani Park"],
  ["Sitapura", 26.782746, 75.837947, "Jaipur"],
  ["Sodala", 26.902037, 75.773594, "Jaipur"],
  ["Tonk Phatak", 26.877699, 75.793949, "Jaipur"],
  ["Transport Nagar", 26.9126, 75.840617, "Ramganj"],
  ["Triton Mall", 26.941494, 75.770884, "Bani Park"],
  ["VKI", 26.972088, 75.778527, "Vishwakarma Industrial Area"],
  ["Vidhyadhar Nagar", 26.962623, 75.772363, "Vidyadhar Nagar"],
  ["World Trade Park", 26.85398, 75.805269, "Jaipur"],
];
const aliases={
  'Amer Fort':'Amber Fort', 'Vidhyadhar Nagar':'Vidyadhar Nagar',
  'Mansarovar':'Mansarover', 'Vaishali Nagar':'Vaishali',
  'C Scheme':'CScheme C-Scheme', 'Jaipur Junction':'Jaipur railway station train station',
  'Jaipur International Airport':'Jaipur airport terminal', 'Sindhi Camp':'bus stand metro',
  'Sawai Man Singh Hospital':'SMS Hospital', 'World Trade Park':'WTP Mall',
  'Johari Bazaar':'Johri Bazar', 'Bapu Bazaar':'Bapu Bazar', 'Tonk Phatak':'Tonk Fatak'
};
const words=text=>text.normalize('NFKD').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
export function searchJaipurPlaces(query){
  const terms=words(query).filter(word=>word!=='jaipur');
  return places.filter(([name,,,area])=>{
    const tokens=words(name+' '+(aliases[name]||'')+' '+area);
    return terms.every(term=>tokens.some(token=>token.startsWith(term)));
  }).slice(0,8).map(([name,lat,lng,area])=>({name,lat,lng,label:[...new Set([name,area,'Jaipur'])].join(', ')}));
}
