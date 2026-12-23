// Run only in the offline sandbox. Native SVG labels keep the output rasterizable.
window.addEventListener('message', async ({source, ports, data}) => {
  if (source !== parent || !ports[0] || typeof data !== 'string') return;
  try {
    mermaid.initialize({startOnLoad:false,securityLevel:'strict',htmlLabels:false,
      flowchart:{htmlLabels:false,useMaxWidth:false},suppressErrorRendering:true});
    while (!document.body.offsetWidth) await new Promise(resolve=>setTimeout(resolve,25));
    await document.fonts.ready;
    const {svg} = await mermaid.render('diagram',data);
    ports[0].postMessage(svg);
  } catch {
    ports[0].postMessage(null);
  }
},{once:true});
