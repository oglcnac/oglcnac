// Upper tail of the hypergeometric distribution, conditional on both margins.
(function(root) {
  const logFact = [0];
  function choose(n,k) {
    for (let i=logFact.length;i<=n;i++) logFact.push(logFact[i-1]+Math.log(i));
    return logFact[n]-logFact[k]-logFact[n-k];
  }
  function tail(N,K,n,k) {
    if (k<=Math.max(0,n+K-N)) return 1;
    const denominator = choose(N,n);
    let sum = 0;
    for (let i=k;i<=Math.min(K,n);i++)
      sum += Math.exp(choose(K,i)+choose(N-K,n-i)-denominator);
    return Math.min(sum,1);
  }
  function calculate(foreground,universe) {
    const tests = [
      ['Same-site phosphorylation','same_site_phosphorylation'],
      ['Nearby phosphorylation','nearby_phosphorylation'],
      ['Nearby acetylation','nearby_acetylation'],
      ['Nearby ubiquitination','nearby_ubiquitination'],
      ['Unique peptide support','unique_peptide_support'],
      ['Observed PDB segment','observed_segment_entries']
    ];
    const results = tests.map(([label,key])=>{
      function counts(items) {
        const known = items.filter(r=>r[key]!=='' && Number.isFinite(Number(r[key])));
        return [known.length,known.filter(r=>Number(r[key])>0).length];
      }
      const [n,k] = counts(foreground), [N,K] = counts(universe);
      const testable = n>0 && N>n && K>0 && K<N;
      return {label,n,k,N,K,fold:n&&K?k*N/(n*K):null,p:testable?tail(N,K,n,k):null,q:null};
    });
    const sorted = results.filter(t=>t.p!==null).sort((a,b)=>a.p-b.p);
    let q = 1;
    for (let i=sorted.length-1;i>=0;i--) {
      q = Math.min(q,sorted[i].p*sorted.length/(i+1));
      sorted[i].q=q;
    }
    return results;
  }
  // A probability that underflows to 0 in double precision is below ~1e-300, not zero.
  function formatProbability(value,digits=3){
    if (value===null||value===undefined||Number.isNaN(value)) return '—';
    return value===0?'< 1e−300':Number(value).toPrecision(digits);
  }
  if (typeof module!=='undefined') module.exports={tail,calculate,formatProbability};
  else { root.SiteEnrichment=calculate; root.SiteUpperTail=tail; root.SiteFormatProbability=formatProbability; }
})(globalThis);
