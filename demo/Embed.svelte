<script>
  import { IdsInput } from '../src/svelte/index.js'
  import { smallSealAdapter } from '../src/adapter/index.js'
  import ids from '../data/babelstone-ids.tsv.gz?url'
  import layers from '../data/tangut-layers.json.gz?url'
  import projectIds from '../data/ids-project.tsv.gz?url'
  import overwriteIds from '../data/ids-overwrites.tsv?url'
  import components from '../data/ids-components.tsv?url'
  import sealData from '../data/small-seal.json.gz?url'
  import sealIds from '../data/seal-ids.tsv.gz?url'
  import sealAssociations from '../data/seal-component-associations.json.gz?url'
  import shuishuData from '../data/shuishu.json.gz?url'
  import jurchenData from '../data/jurchen.json.gz?url'
  import parts from '../data/ids-parts.json?url'
  import forms from '../data/component-forms.tsv?url'
  import names from '../data/component-names.tsv?url'
  import folds from '../data/component-name-folds.tsv?url'
  import characterInfo from '../data/character-info.json.gz?url'
  import characters from '../data/character-vocabulary.tsv.gz?url'
  const adapter = smallSealAdapter({ data: sealData, sealIds, sealAssociations, shuishu: shuishuData, jurchen: jurchenData, ids, layers, project: projectIds, overwrite: overwriteIds, components, parts, forms, names, folds, characters, characterInfo })
  let value = $state('')
  let used = $state('')
</script>

<main>
  <IdsInput {adapter} char="疑" bind:value onuse={sequence => used = sequence} />
  <output class="used" lang="ja">{used}</output>
</main>

<style>
  main{max-width:720px;margin:24px auto;padding:16px;border-radius:var(--ui-radius-2xl);background:var(--ui-color-surface);box-shadow:var(--ui-shadow-1)}
  .used{display:block;margin-top:8px;font-family:var(--cjk);font-size:20px}
</style>
