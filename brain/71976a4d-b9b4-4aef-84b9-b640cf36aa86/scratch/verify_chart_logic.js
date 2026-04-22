
function interpolateZeroes(data) {
  const result = [...data];
  const n = result.length;
  if (n === 0) return result;

  let first = -1, last = -1;
  for (let i = 0; i < n; i++) {
    if (result[i] !== 0) {
      if (first === -1) first = i;
      last = i;
    }
  }

  if (first === -1) return result;

  for (let i = 0; i < first; i++) result[i] = result[first];
  for (let i = last + 1; i < n; i++) result[i] = result[last];

  for (let i = first + 1; i < last; i++) {
    if (result[i] === 0) {
      let prev = i - 1;
      let next = i + 1;
      while (next < last && result[next] === 0) next++;
      
      const valPrev = result[prev];
      const valNext = result[next];
      result[i] = valPrev + (valNext - valPrev) * ((i - prev) / (next - prev));
    }
  }
  return result;
}

const testData = [0, 0, 10, 0, 0, 40, 0, 0];
console.log("Interpolated:", interpolateZeroes(testData));

const testEmpty = [0, 0, 0];
console.log("Empty:", interpolateZeroes(testEmpty));

const testLeading = [5, 0, 15];
console.log("Leading:", interpolateZeroes(testLeading));
