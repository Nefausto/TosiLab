function exerciseDemoAssets(markup) {
  const styles = markup.match(/<style>([\s\S]*?)<\/style>/);
  const script = markup.match(/<script>([\s\S]*?)<\/script>/);
  if (!styles || !script) throw new Error("Revisar el formato del prototipo local");
  return {
    "ejercicios-demo.html": markup
      .replace(styles[0], '<link rel="stylesheet" href="/ejercicios-demo.css?v=10">')
      .replace(script[0], '<script src="/ejercicios-demo.js?v=10" defer></script>'),
    "ejercicios-demo.css": styles[1],
    "ejercicios-demo.js": script[1]
  };
}

module.exports = { exerciseDemoAssets };
