export function link(gl: WebGL2RenderingContext, source: string, vertex?: string) {
  const program = gl.createProgram()
  if (!program) throw Error('Quartz shader program unavailable')
  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) throw Error('Quartz shader unavailable')
    try {
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    } finally {
      gl.deleteShader(shader)
    }
  }
  try {
    attach(
      gl.VERTEX_SHADER,
      vertex ?? `#version 300 es
  uniform vec2 resolution;
  const vec2 crown[6] = vec2[6](
    vec2(0., .40), vec2(.10, .29), vec2(.64, 0.),
    vec2(1., .33), vec2(1., 1.), vec2(0., 1.)
  );
  void main() {
    vec2 p = crown[gl_VertexID];
    if (p.y < 1.) p.y -= 4. / resolution.y;
    gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.);
  }`,
    )
    attach(gl.FRAGMENT_SHADER, source)
    gl.linkProgram(program)
    return program
  } catch (error) {
    gl.deleteProgram(program)
    throw error
  }
}
