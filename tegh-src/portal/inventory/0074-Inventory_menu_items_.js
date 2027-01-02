  /* @area inventory: Inventory menu items (P1 registry) */
  teghMenuRegistry.add("Inventory",[
    ['Stocked Items',()=>openInventory('items')],
    ['Stock Counts',()=>openInventory('counts')],
    ['Stock Transfers',()=>openInventory('transfers')],
    ['Stock Adjustments',()=>openInventory('adjust')],
    ['Inventory Write-downs',()=>openInventory('writedown')],
    ['Purchase Orders',()=>openOrders('purchase')],
    ['Sales Orders',()=>openOrders('sales')],
    ['Inventory Settings',()=>openInventory('settings')],
    ['Inventory Valuation',()=>openInventoryReport('inventory-valuation')],
    ['Stock Movement History',()=>openInventoryReport('inventory-movements')],
    ['Cost of Goods Sold and Gross Margin',()=>openInventoryReport('inventory-cogs')],
    ['Stock Movements Log',()=>openInventory('movements')],
    ['Product Activity',()=>openProductActivityReport()]
  ]);
