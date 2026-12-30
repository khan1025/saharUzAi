export function fixture(day){
 return {
 branches:{success:true,isSuperAdmin:true,branches:[{id:'b',name:'Markaz'}]},
 stock:{success:true,branchId:'b',count:1,items:[{branch_id:'b',product_id:'p',product_name:'Sut',sale_price:13000,quantity:5.5,reserved_quantity:1.5,available_quantity:4,low_stock_threshold:5,status:'LOW_STOCK',unit:'l',cost_price:9999}]},
 employees:{success:true,is_super_admin:true,effective_branch_id:'ALL',employees:[{id:'e',full_name:'Test',position:'Kassir',status:'ACTIVE',phone_number:'private',pin_hash:'private'}]},
 shifts:{success:true,shifts:[{id:'s',cashier_id:'e',cashier_name:'Test',branch:'Markaz',business_date:day,opened_at:day+'T06:00:00Z',closed_at:day+'T08:30:00Z',status:'CLOSED',total_sales:40000,refunds_amount:3000}]}
 }
}
