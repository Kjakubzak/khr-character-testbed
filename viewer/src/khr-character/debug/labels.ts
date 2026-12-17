const short = (extension: string) => extension.replace(/^KHR_node_/, '');

/** One label per node carrying KHR node data (or a mesh with primitive hints): its index, then the file's words. */
export function fileLabelTargets(gltf: Record<string, any>): Array<{ node: number; text: string }> {
  const labels: Array<{ node: number; text: string }> = [];
  (Array.isArray(gltf.nodes) ? gltf.nodes : []).forEach((node: any, index: number) => {
    const ext = node?.extensions ?? {};
    const parts: string[] = [];
    const cam = ext.KHR_node_camera_hint;
    if (cam != null) parts.push(`${short('KHR_node_camera_hint')} ${cam.role ?? '?'}${cam.label ? ` "${cam.label}"` : ''}${Number.isInteger(cam.targetNode) ? ` → #${cam.targetNode}` : ''}`);
    if (ext.KHR_node_lookat_target != null) parts.push(`${short('KHR_node_lookat_target')}${ext.KHR_node_lookat_target.hint ? ` ${ext.KHR_node_lookat_target.hint}` : ''}`);
    const vis = ext.KHR_node_visibility_hint;
    if (vis != null) parts.push(`${short('KHR_node_visibility_hint')} ${(vis.roles ?? []).join(',')}${vis.label ? ` "${vis.label}"` : ''}`);
    if (ext.KHR_node_visibility != null && 'visible' in ext.KHR_node_visibility) parts.push(`visibility ${ext.KHR_node_visibility.visible}`);
    if (Number.isInteger(node?.mesh)) {
      (gltf.meshes?.[node.mesh]?.primitives ?? []).forEach((primitive: any, p: number) => {
        const hint = primitive?.extensions?.KHR_mesh_primitive_visibility_hint;
        if (hint != null) parts.push(`mesh ${node.mesh} prim ${p} visibility ${(hint.roles ?? []).join(',')}`);
      });
    }
    if (parts.length) labels.push({ node: index, text: `#${index} ${parts.join(' · ')}` });
  });
  return labels;
}
