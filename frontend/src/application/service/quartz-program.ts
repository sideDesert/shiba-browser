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
  void main() {
    vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
    gl_Position = vec4(p, 0., 1.);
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
