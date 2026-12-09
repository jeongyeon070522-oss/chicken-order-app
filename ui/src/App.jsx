import { useEffect, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'https://chicken-order-app.onrender.com';

const DEFAULT_MENUS = [
  {
    id: 1,
    name: '황금올리브 후라이드',
    description: '겉은 바삭하고 속은 촉촉한 정통 후라이드 치킨',
    price: 20000,
    image_url: 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?w=500&q=80',
    stock_quantity: 10,
  },
  {
    id: 2,
    name: '매콤달콤 양념치킨',
    description: '특제 양념 소스로 버무려 남녀노소 좋아하는 맛',
    price: 21000,
    image_url: 'https://images.unsplash.com/photo-1562967914-608f82629710?w=500&q=80',
    stock_quantity: 10,
  },
  {
    id: 3,
    name: '단짠 간장마늘치킨',
    description: '알싸한 마늘과 달콤한 간장 소스의 조화',
    price: 21000,
    image_url: 'https://images.unsplash.com/photo-1527477396000-e27163b481c2?w=500&q=80',
    stock_quantity: 10,
  },
];

const OPTIONS = [
  { id: 'boneless', name: '순살 변경', price: 2000 },
  { id: 'cola', name: '콜라 1.25L 추가', price: 2000 },
  { id: 'radish', name: '치킨무 추가', price: 500 },
];

export default function App() {
  const [tab, setTab] = useState('order');
  const [menus, setMenus] = useState(DEFAULT_MENUS);
  const [orders, setOrders] = useState([]);
  const [selectedOpts, setSelectedOpts] = useState({});
  const [cart, setCart] = useState([]);

  const loadAll = async () => {
    try {
      const [mRes, oRes] = await Promise.all([
        fetch(`${API_URL}/api/menus`),
        fetch(`${API_URL}/api/orders`),
      ]);
      if (mRes.ok) {
        const data = await mRes.json();
        if (Array.isArray(data) && data.length > 0) setMenus(data);
      }
      if (oRes.ok) {
        const oData = await oRes.json();
        if (Array.isArray(oData)) setOrders(oData);
      }
    } catch (e) {
      console.error('데이터 로딩 오류:', e);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleOption = (menuId, opt) => {
    setSelectedOpts((prev) => {
      const list = prev[menuId] || [];
      const exists = list.some((x) => x.id === opt.id);
      const next = exists ? list.filter((x) => x.id !== opt.id) : [...list, opt];
      return { ...prev, [menuId]: next };
    });
  };

  const addToCart = (menu) => {
    if (menu.stock_quantity <= 0) return;
    const opts = selectedOpts[menu.id] || [];
    const optText = opts.map((o) => o.name).join(', ');
    const optPrice = opts.reduce((acc, o) => acc + o.price, 0);
    const unitPrice = menu.price + optPrice;
    const key = `${menu.id}-${optText}`;

    setCart((prev) => {
      const found = prev.find((item) => item.key === key);
      if (found) {
        if (found.quantity + 1 > menu.stock_quantity) {
          alert('남은 재고 수량을 초과할 수 없습니다.');
          return prev;
        }
        return prev.map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [
        ...prev,
        {
          key,
          menuId: menu.id,
          name: menu.name,
          options: optText,
          unitPrice,
          quantity: 1,
        },
      ];
    });
  };

  const changeQty = (key, diff) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const menu = menus.find((m) => m.id === item.menuId);
          const nextQty = item.quantity + diff;
          if (menu && nextQty > menu.stock_quantity) {
            alert('재고가 부족합니다.');
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const totalPrice = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const submitOrder = async () => {
    if (cart.length === 0) {
      alert('장바구니가 비어 있어요.');
      return;
    }
    try {
      const res = await fetch(`${API_URL}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: cart, total_price: totalPrice }),
      });
      if (res.ok) {
        alert('주문이 정상적으로 접수되었습니다!');
        setCart([]);
        setSelectedOpts({});
        loadAll();
        return;
      }
    } catch (e) {
      console.error(e);
    }

    const localOrder = {
      id: Date.now(),
      items: cart,
      total_price: totalPrice,
      status: '주문 접수',
      created_at: new Date().toISOString(),
    };
    setOrders((prev) => [localOrder, ...prev]);
    setMenus((prev) =>
      prev.map((m) => {
        const bought = cart
          .filter((i) => i.menuId === m.id)
          .reduce((s, i) => s + i.quantity, 0);
        return { ...m, stock_quantity: Math.max(0, m.stock_quantity - bought) };
      })
    );
    alert('주문이 접수되었습니다!');
    setCart([]);
    setSelectedOpts({});
  };

  const changeStock = async (menuId, nextStock) => {
    const safeStock = Math.max(0, nextStock);
    setMenus((prev) =>
      prev.map((m) => (m.id === menuId ? { ...m, stock_quantity: safeStock } : m))
    );
    try {
      await fetch(`${API_URL}/api/menus/${menuId}/stock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stock_quantity: safeStock }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  const changeStatus = async (orderId, status) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o))
    );
    try {
      await fetch(`${API_URL}/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="wrap">
      <header className="top-bar">
        <h1>CHICKEN - 치킨 주문 앱</h1>
        <div>
          <button className={tab === 'order' ? 'active' : ''} onClick={() => setTab('order')}>
            주문하기
          </button>
          <button className={tab === 'admin' ? 'active' : ''} onClick={() => setTab('admin')}>
            관리자
          </button>
        </div>
      </header>

      {tab === 'order' ? (
        <main>
          <div className="grid-3">
            {menus.map((menu) => (
              <div className="card" key={menu.id}>
                <img src={menu.image_url} alt={menu.name} />
                <h3>{menu.name}</h3>
                <p className="price">{menu.price.toLocaleString()}원</p>
                <p className="desc">{menu.description}</p>
                <div className="opts">
                  {OPTIONS.map((opt) => (
                    <label key={opt.id}>
                      <input
                        type="checkbox"
                        disabled={menu.stock_quantity <= 0}
                        checked={(selectedOpts[menu.id] || []).some((x) => x.id === opt.id)}
                        onChange={() => toggleOption(menu.id, opt)}
                      />
                      {opt.name} (+{opt.price.toLocaleString()}원)
                    </label>
                  ))}
                </div>
                <button
                  className="main-btn"
                  disabled={menu.stock_quantity <= 0}
                  onClick={() => addToCart(menu)}
                >
                  {menu.stock_quantity <= 0 ? '품절' : '담기'}
                </button>
              </div>
            ))}
          </div>

          <section className="card cart-box">
            <h2>장바구니</h2>
            <div className="cart-split">
              <div>
                {cart.length === 0 ? (
                  <p>담긴 메뉴가 없습니다.</p>
                ) : (
                  cart.map((item) => (
                    <div className="cart-item" key={item.key}>
                      <span>
                        <strong>{item.name}</strong> {item.options && `(${item.options})`}
                      </span>
                      <div>
                        <span>{(item.unitPrice * item.quantity).toLocaleString()}원 </span>
                        <button onClick={() => changeQty(item.key, -1)}>-</button>
                        <span> {item.quantity} </span>
                        <button onClick={() => changeQty(item.key, 1)}>+</button>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="cart-right">
                <p className="total-text">총 금액: <strong>{totalPrice.toLocaleString()}원</strong></p>
                <button className="main-btn" onClick={submitOrder}>
                  주문하기
                </button>
              </div>
            </div>
          </section>
        </main>
      ) : (
        <main>
          <section className="card">
            <h2>관리자 대시보드</h2>
            <div className="dash-4">
              <div className="stat">총 주문<br /><strong>{orders.length}</strong></div>
              <div className="stat">주문 접수<br /><strong>{orders.filter((o) => o.status === '주문 접수').length}</strong></div>
              <div className="stat">조리 중<br /><strong>{orders.filter((o) => o.status === '조리 중').length}</strong></div>
              <div className="stat">조리 완료<br /><strong>{orders.filter((o) => o.status === '조리 완료').length}</strong></div>
            </div>
          </section>

          <section className="card">
            <h2>재고 현황</h2>
            <div className="grid-3">
              {menus.map((menu) => (
                <div className="stock-card" key={menu.id}>
                  <strong>{menu.name}</strong>
                  <span className="badge">
                    {menu.stock_quantity === 0 ? '품절' : menu.stock_quantity < 5 ? '주의' : '정상'}
                  </span>
                  <p className="stock-num">{menu.stock_quantity}개</p>
                  <button onClick={() => changeStock(menu.id, menu.stock_quantity - 1)}>-</button>
                  <button onClick={() => changeStock(menu.id, menu.stock_quantity + 1)}>+</button>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>주문 현황</h2>
            {orders.length === 0 ? (
              <p>접수된 주문이 없습니다.</p>
            ) : (
              orders.map((order) => (
                <div className="order-row" key={order.id}>
                  <div>
                    <small>{new Date(order.created_at).toLocaleString('ko-KR')}</small>
                    <p>
                      {order.items
                        .map((i) => `${i.name}${i.options ? `(${i.options})` : ''} x ${i.quantity}`)
                        .join(', ')}
                    </p>
                  </div>
                  <div className="order-right">
                    <strong>{order.total_price.toLocaleString()}원 </strong>
                    {order.status === '주문 접수' && (
                      <button className="sub-btn" onClick={() => changeStatus(order.id, '조리 중')}>
                        조리 시작
                      </button>
                    )}
                    {order.status === '조리 중' && (
                      <button className="sub-btn" onClick={() => changeStatus(order.id, '조리 완료')}>
                        조리 완료
                      </button>
                    )}
                    {order.status === '조리 완료' && <span className="done">완료</span>}
                  </div>
                </div>
              ))
            )}
          </section>
        </main>
      )}
    </div>
  );
}
