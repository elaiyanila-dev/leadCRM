require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { resolveMetaClient } = require('../lib/lead-workflow');
const { findClientByFbIdentifier } = require('../lib/fb-page-mapping');

const SEMI_PAGE_ID = '122099543643299876';
const SEMI_CLIENT_ID = 'cb980921-81f6-4775-a2d3-349bf43dd4b9';

(async () => {
  console.log('\n=== Test 1: findClientByFbIdentifier (new indexed path) ===');
  const direct = await findClientByFbIdentifier({ pageId: SEMI_PAGE_ID });
  if (direct?.client?.id === SEMI_CLIENT_ID) {
    console.log(`  PASS — resolved to ${direct.client.name} (${direct.client.id})`);
    console.log(`         fbPage row: page_id=${direct.fbPage.page_id} form_id=${direct.fbPage.form_id}`);
  } else {
    console.log(`  FAIL — expected ${SEMI_CLIENT_ID}, got`, direct);
  }

  console.log('\n=== Test 2: resolveMetaClient with semi page_id ===');
  const byPage = await resolveMetaClient({ pageId: SEMI_PAGE_ID });
  console.log(byPage?.id === SEMI_CLIENT_ID
    ? `  PASS — resolved to ${byPage.name} (${byPage.id})`
    : `  FAIL — got ${JSON.stringify(byPage)}`);

  console.log('\n=== Test 3: resolveMetaClient with semi form_id ===');
  const byForm = await resolveMetaClient({ formId: SEMI_PAGE_ID });
  console.log(byForm?.id === SEMI_CLIENT_ID
    ? `  PASS — resolved to ${byForm.name} (${byForm.id})`
    : `  FAIL — got ${JSON.stringify(byForm)}`);

  console.log('\n=== Test 4: unknown page_id returns null ===');
  const unknown = await resolveMetaClient({ pageId: '999999999999999' });
  console.log(unknown === null
    ? '  PASS — returned null as expected'
    : `  FAIL — got ${JSON.stringify(unknown)}`);

  console.log('\n=== Test 5: empty input returns null ===');
  const empty = await resolveMetaClient({});
  console.log(empty === null
    ? '  PASS — returned null'
    : `  FAIL — got ${JSON.stringify(empty)}`);

  process.exit(0);
})();
