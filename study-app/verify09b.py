# 09강 2회차: 해설 216번(이중 치환), 230번(x 없는 식 + 초기조건) 검산
from sympy import symbols, log, sec, cos, tan, pi, diff, simplify, Rational, Function, dsolve, Eq, series, atan, sqrt
x, C1, C2 = symbols('x C1 C2')
def res216(y): return simplify(diff(y, x, 2) - (x + diff(y, x))**2)
print("216 answer  :", res216(-x**2/2 + log(sec(x + C1)) + C2))
for nm, y in [("no -x^2/2", log(sec(x + C1)) + C2), ("+x^2/2", x**2/2 + log(sec(x + C1)) + C2),
              ("stop at p", tan(x + C1) - x + C2), ("ln cos", -x**2/2 + log(cos(x + C1)) + C2)]:
    print("216 wrong", nm, ":", res216(y) != 0)
def chk230(y):
    return simplify(diff(y, x, 2) + y*diff(y, x)), y.subs(x, 0), simplify(diff(y, x).subs(x, 0))
print("230 answer tan(pi/4 - x/2):", chk230(tan(pi/4 - x/2)))
for nm, y in [("tan(x/2+pi/4)", tan(x/2 + pi/4)), ("tan(pi/4 - x)", tan(pi/4 - x)), ("1/(1+x)", 1/(1 + x))]:
    print("230 wrong", nm, ":", chk230(y))
# 230 방법 2: 급수 해 비교 (y''=-yy', y(0)=1, y'(0)=-1 → 테일러 계수 직접 계산)
c = [1, -1]; ys = 1 - x
for k in range(2, 7):
    yy = sum(c[i]*x**i for i in range(len(c)))
    ypp = (-yy*diff(yy, x)).expand()
    c.append(ypp.coeff(x, k-2) / (k*(k-1)))
print("series match:", simplify(series(tan(pi/4 - x/2), x, 0, 7).removeO() - sum(c[i]*x**i for i in range(7))) == 0)
# 216 방법 2: dsolve 로 p 식 z'=(x+z)^2 풀기
z = Function('z')
print("216 p:", dsolve(Eq(z(x).diff(x), (x + z(x))**2)))
from sympy import tan as T, sec as Se; print("216 z=tan(x+C1)-x:", simplify(diff(T(x+C1)-x,x)-(x+T(x+C1)-x)**2))
