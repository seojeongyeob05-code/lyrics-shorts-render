# 04강 2회차(해설 재대조) 새 문제 검산: 방법 1 μ 를 곱해 완전성·해 대입, 방법 2 sympy 로 R(x), R(y) 공식에서 μ 를 다시 계산
import sympy as sp
x, y = sp.symbols('x y')
def exact(M, N): return sp.simplify(sp.diff(M, y) - sp.diff(N, x)) == 0
def solves(F, M, N): return sp.simplify(sp.diff(F, x)*N - sp.diff(F, y)*M) == 0
def mu_x(M, N):
    r = sp.simplify((sp.diff(M, y) - sp.diff(N, x))/N); assert not r.has(y); return sp.simplify(sp.exp(sp.integrate(r, x)))
def mu_y(M, N):
    r = sp.simplify((sp.diff(N, x) - sp.diff(M, y))/M); assert not r.has(x); return sp.simplify(sp.exp(sp.integrate(r, y)))
# 127: -cos y dx + 2 sin y dy = 0, μ(x) = e^{x/2}, μ(y) = 1/cos y
M, N = -sp.cos(y), 2*sp.sin(y)
assert not exact(M, N)
mx, my = mu_x(M, N), mu_y(M, N); print('127 mu:', mx, '|', my)
assert sp.simplify(mx - sp.exp(x/2)) == 0 and sp.simplify(my - 1/sp.cos(y)) == 0
assert exact(mx*M, mx*N) and exact(my*M, my*N)
for bad in [sp.exp(2*x), sp.cos(y)]:
    assert not exact(bad*M, bad*N)
assert solves(sp.exp(x)*sp.cos(y)**2, M, N) and solves(sp.exp(x/2)*sp.cos(y), M, N)
# 134: cos x dx + (1 + 2/y) sin x dy = 0, μ = y^2 e^y
M, N = sp.cos(x), (1 + 2/y)*sp.sin(x)
m = mu_y(M, N); print('134 mu:', m)
assert sp.simplify(m - y**2*sp.exp(y)) == 0 and exact(m*M, m*N)
for bad in [sp.exp(y) + y**2, y**2, sp.exp(y)]:
    assert not exact(bad*M, bad*N)
assert solves(y**2*sp.exp(y)*sp.sin(x), M, N)
# 116: (e^{x+y} + y e^y) dx + (x e^y - 1) dy = 0, μ = e^{-y}, y(ln 2) = 0 -> C = 3
M, N = sp.exp(x + y) + y*sp.exp(y), x*sp.exp(y) - 1
m = mu_y(M, N); print('116 mu:', m); assert sp.simplify(m - sp.exp(-y)) == 0
F = sp.exp(x) + x*y + sp.exp(-y)
assert solves(F, M, N) and sp.simplify(F.subs({x: sp.log(2), y: 0})) == 3
assert sp.simplify((sp.exp(x) + x*y - sp.exp(-y)).subs({x: sp.log(2), y: 0})) == 1  # 부호 실수하면 1
# 기존 문제 (x^2+y^2+x)dx + xy dy: μ = x
M, N = x**2 + y**2 + x, x*y; assert sp.simplify(mu_x(M, N) - x) == 0
print('verify04c OK')
