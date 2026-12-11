// Frozen copy of the pre-registered list (PREREGISTRATION.md). Reserves are used in order only.
export const TARGETS = [
  [2013, "FORD", "ESCAPE", "suv"], [2012, "FORD", "FOCUS", "sedan"], [2015, "HONDA", "CR-V", "suv"],
  [2014, "TOYOTA", "CAMRY", "sedan"], [2015, "CHEVROLET", "SILVERADO 1500", "pickup"], [2014, "RAM", "1500", "pickup"],
  [2016, "HONDA", "CIVIC", "sedan"], [2011, "HYUNDAI", "SONATA", "sedan"], [2014, "JEEP", "GRAND CHEROKEE", "suv"],
  [2015, "TOYOTA", "RAV4", "suv"], [2014, "HONDA", "ODYSSEY", "minivan"], [2013, "DODGE", "GRAND CARAVAN", "minivan"],
  [2017, "CHEVROLET", "BOLT EV", "hatch"], [2013, "NISSAN", "LEAF", "hatch"], [2015, "SUBARU", "OUTBACK", "wagon"],
  [2016, "MAZDA", "CX-5", "suv"], [2012, "CHEVROLET", "EQUINOX", "suv"], [2018, "TESLA", "MODEL 3", "sedan"],
  [2014, "VOLKSWAGEN", "JETTA", "sedan"], [2015, "FORD", "F-150", "pickup"],
].map(([year, make, model, body]) => ({ year, make, model, body }));
export const RESERVES = [[2013, "KIA", "SORENTO", "suv"], [2016, "NISSAN", "ROGUE", "suv"], [2015, "HYUNDAI", "ELANTRA", "sedan"]]
  .map(([year, make, model, body]) => ({ year, make, model, body }));
export const slug = (t) => `${t.year}-${t.make}-${t.model}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
