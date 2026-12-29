/* CI SOLAR MATH — shared astronomy for the terminator + board sun lines.
   Pure NOAA solar-calculator math (fractional-year series): subsolar point,
   sunrise/sunset for any lat/lon/date. No data source, no network — the sun
   is computed, not fetched. Accuracy is ~1–2 minutes / ~0.3°, which is all a
   shading gradient and a sunrise line need. Loaded by index.html (globe
   modules) and board.html (board.js sun section); every consumer guards on
   window.CISolar so a missing file degrades to "no sun data", never a crash. */
(function () {
  'use strict';
  var DTR = Math.PI / 180, RTD = 180 / Math.PI;
  function dayOfYear(d) {
    return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) -
      Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400e3);
  }
  /* NOAA fractional-year terms: equation of time (minutes) + declination (rad). */
  function terms(date) {
    var hour = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
    var g = (2 * Math.PI / 365) * (dayOfYear(date) - 1 + (hour - 12) / 24);
    var eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    var decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) -
      0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) -
      0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    return { eqtime: eqtime, decl: decl };
  }
  function normLon(lon) { while (lon > 180) lon -= 360; while (lon < -180) lon += 360; return lon; }
  /* The point where the sun is directly overhead at `date`. */
  function subsolar(date) {
    var t = terms(date);
    var utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
    // Local solar noon (UTC minutes) at longitude L: 720 - 4L - eqtime.
    // Invert for the longitude where solar noon is right now.
    var lon = (720 - t.eqtime - utcMin) / 4;
    return { lat: t.decl * RTD, lon: normLon(lon), declRad: t.decl, eqtimeMin: t.eqtime };
  }
  /* Sunrise/sunset (UTC Date objects on `date`'s UTC day) for a place.
     zenith 90.833° — the official sunrise/sunset (upper limb + refraction).
     Returns { polar: 'day'|'night' } when the sun never sets / never rises. */
  function sunTimes(lat, lon, date) {
    var t = terms(date);
    var cosH = Math.cos(90.833 * DTR) / (Math.cos(lat * DTR) * Math.cos(t.decl)) -
      Math.tan(lat * DTR) * Math.tan(t.decl);
    if (cosH < -1) return { polar: 'day' };
    if (cosH > 1) return { polar: 'night' };
    var ha = Math.acos(cosH) * RTD; // degrees
    var y = date.getUTCFullYear(), m = date.getUTCMonth(), d = date.getUTCDate();
    var riseMin = 720 - 4 * (lon + ha) - t.eqtime;
    var setMin = 720 - 4 * (lon - ha) - t.eqtime;
    return {
      sunrise: new Date(Date.UTC(y, m, d) + riseMin * 60000),
      sunset: new Date(Date.UTC(y, m, d) + setMin * 60000),
      dayLengthMin: Math.round(8 * ha),
    };
  }
  window.CISolar = { subsolar: subsolar, sunTimes: sunTimes, terms: terms };
})();
