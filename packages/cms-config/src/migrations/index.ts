import * as migration_20261122_101638_cms_baseline from './20261122_101638_cms_baseline';
import * as migration_20261123_163823_wp03_site_navigation from './20261123_163823_wp03_site_navigation';
import * as migration_20261123_170700_wp03_tracking_consent from './20261123_170700_wp03_tracking_consent';
import * as migration_20261123_174557_wp04_listing_filter_fields from './20261123_174557_wp04_listing_filter_fields';
import * as migration_20261123_180241_home_blocks from './20261123_180241_home_blocks';
import * as migration_20261124_062616_page_blocks from './20261124_062616_page_blocks';
import * as migration_20261124_125706_location_tile_style from './20261124_125706_location_tile_style';
import * as migration_20261124_132428_directory_excerpt from './20261124_132428_directory_excerpt';
import * as migration_20261124_132447_directory_categories from './20261124_132447_directory_categories';
import * as migration_20261124_143116_crm_location_tree from './20261124_143116_crm_location_tree';
import * as migration_20261125_023744_listing_agent from './20261125_023744_listing_agent';
import * as migration_20261125_025939_location_guide from './20261125_025939_location_guide';
import * as migration_20261125_070920_crm_sync_cursor from './20261125_070920_crm_sync_cursor';
import * as migration_20261129_084737_comps_v2_settings from './20261129_084737_comps_v2_settings';
import * as migration_20261129_180117_comps_v2_deals from './20261129_180117_comps_v2_deals';
import * as migration_20261129_180118_comps_v2_deals_bare from './20261129_180118_comps_v2_deals_bare';
import * as migration_20261130_173307_comps_v2_listings from './20261130_173307_comps_v2_listings';
import * as migration_20261204_020000_comps_history_user_delete from './20261204_020000_comps_history_user_delete';
import * as migration_20261222_104215_comps_imports from './20261222_104215_comps_imports';
import * as migration_20261228_090540_comps_website_location from './20261228_090540_comps_website_location';

export const migrations = [
  {
    up: migration_20261122_101638_cms_baseline.up,
    down: migration_20261122_101638_cms_baseline.down,
    name: '20261122_101638_cms_baseline',
  },
  {
    up: migration_20261123_163823_wp03_site_navigation.up,
    down: migration_20261123_163823_wp03_site_navigation.down,
    name: '20261123_163823_wp03_site_navigation',
  },
  {
    up: migration_20261123_170700_wp03_tracking_consent.up,
    down: migration_20261123_170700_wp03_tracking_consent.down,
    name: '20261123_170700_wp03_tracking_consent',
  },
  {
    up: migration_20261123_174557_wp04_listing_filter_fields.up,
    down: migration_20261123_174557_wp04_listing_filter_fields.down,
    name: '20261123_174557_wp04_listing_filter_fields',
  },
  {
    up: migration_20261123_180241_home_blocks.up,
    down: migration_20261123_180241_home_blocks.down,
    name: '20261123_180241_home_blocks',
  },
  {
    up: migration_20261124_062616_page_blocks.up,
    down: migration_20261124_062616_page_blocks.down,
    name: '20261124_062616_page_blocks',
  },
  {
    up: migration_20261124_125706_location_tile_style.up,
    down: migration_20261124_125706_location_tile_style.down,
    name: '20261124_125706_location_tile_style',
  },
  {
    up: migration_20261124_132428_directory_excerpt.up,
    down: migration_20261124_132428_directory_excerpt.down,
    name: '20261124_132428_directory_excerpt',
  },
  {
    up: migration_20261124_132447_directory_categories.up,
    down: migration_20261124_132447_directory_categories.down,
    name: '20261124_132447_directory_categories',
  },
  {
    up: migration_20261124_143116_crm_location_tree.up,
    down: migration_20261124_143116_crm_location_tree.down,
    name: '20261124_143116_crm_location_tree',
  },
  {
    up: migration_20261125_023744_listing_agent.up,
    down: migration_20261125_023744_listing_agent.down,
    name: '20261125_023744_listing_agent',
  },
  {
    up: migration_20261125_025939_location_guide.up,
    down: migration_20261125_025939_location_guide.down,
    name: '20261125_025939_location_guide',
  },
  {
    up: migration_20261125_070920_crm_sync_cursor.up,
    down: migration_20261125_070920_crm_sync_cursor.down,
    name: '20261125_070920_crm_sync_cursor',
  },
  {
    up: migration_20261129_084737_comps_v2_settings.up,
    down: migration_20261129_084737_comps_v2_settings.down,
    name: '20261129_084737_comps_v2_settings',
  },
  {
    up: migration_20261129_180117_comps_v2_deals.up,
    down: migration_20261129_180117_comps_v2_deals.down,
    name: '20261129_180117_comps_v2_deals',
  },
  {
    up: migration_20261129_180118_comps_v2_deals_bare.up,
    down: migration_20261129_180118_comps_v2_deals_bare.down,
    name: '20261129_180118_comps_v2_deals_bare',
  },
  {
    up: migration_20261130_173307_comps_v2_listings.up,
    down: migration_20261130_173307_comps_v2_listings.down,
    name: '20261130_173307_comps_v2_listings',
  },
  {
    up: migration_20261204_020000_comps_history_user_delete.up,
    down: migration_20261204_020000_comps_history_user_delete.down,
    name: '20261204_020000_comps_history_user_delete',
  },
  {
    up: migration_20261222_104215_comps_imports.up,
    down: migration_20261222_104215_comps_imports.down,
    name: '20261222_104215_comps_imports',
  },
  {
    up: migration_20261228_090540_comps_website_location.up,
    down: migration_20261228_090540_comps_website_location.down,
    name: '20261228_090540_comps_website_location'
  },
];
